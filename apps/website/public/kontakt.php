<?php

/**
 * Kontaktformulare der Website (#108), solange es den eigenen API-Server noch
 * nicht gibt. Gleiche Regeln wie die API (apps/api/src/routes/kontakt.ts):
 *
 * - GET  /kontakt/challenge  ALTCHA-Rätsel, mit HMAC-SHA-256 signiert
 * - POST /kontakt            Anfrage prüfen und per Mail zustellen
 *
 * Die Adressen leitet die .htaccess auf dieses Skript. Gespeichert wird nichts
 * außer kurzlebigen Zählern für das Rate-Limit und Prüfsummen benutzter
 * Rätsel. Die Konfiguration mit dem Geheimnis liegt im Home-Verzeichnis,
 * außerhalb jedes Webroots (docs/runbooks/website-live.md). Ohne sie antwortet
 * das Skript mit 503 und sendet nichts.
 *
 * Läuft auf PHP 8.2 (Hostinger).
 */

declare(strict_types=1);

const FORMULARE = ['erstgespraech' => 'Erstgespräch', 'paket' => 'Paket'];
const ZIELE = [
    'Abnehmen',
    'Allgemeine Fitness',
    'Athletik',
    'Body Toning',
    'Muskelaufbau',
    'Schmerzreduktion',
    'Bewegungs-Schulung',
];
const MELDUNG = [
    'fehler' => 'Beim Senden deiner Nachricht ist ein Fehler aufgetreten. Bitte versuche es später erneut.',
    'pflicht' => 'Bitte fülle dieses Feld aus.',
    'telefon' => 'Bitte gib eine gültige Telefonnummer ein.',
    'email' => 'Bitte gib eine gültige E-Mail-Adresse ein.',
    'ziel' => 'Bitte wähle ein Trainingsziel aus.',
    'einwilligung' => 'Bitte stimme der Verarbeitung deiner Daten zu.',
];
const RAETSEL_GUELTIG = 600;
// Wie die API: etwa 0,2 s am Desktop, auf älteren Handys bis 2 s.
const RAETSEL_KOSTEN = 300;
const MAX_ANFRAGE = 8192;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function antwort(int $status, array $inhalt): never
{
    http_response_code($status);
    echo json_encode($inhalt, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Live liegt das Skript in ~/domains/goldsteinpt.de/public_html und liest
 * ~/goldstein-kontakt/config.php. Staging liegt eine Ebene tiefer im Ordner
 * staging und liest ~/goldstein-kontakt/staging.php, also nie die Live-Datei.
 */
function standard_pfad(): string
{
    $staging = basename(__DIR__) === 'staging';
    $home = dirname(__DIR__, $staging ? 4 : 3);
    return $home . '/goldstein-kontakt/' . ($staging ? 'staging.php' : 'config.php');
}

/** @return array{secret: string, to: string, from: string, data_dir: string, mail_log?: string, limits?: array<string, array{int, int}>} */
function konfiguration(): array
{
    $pfad = getenv('GOLDSTEIN_KONTAKT_CONFIG') ?: standard_pfad();
    if (!is_file($pfad)) {
        antwort(503, ['error' => MELDUNG['fehler']]);
    }
    $config = require $pfad;
    $gueltig = is_array($config)
        && is_string($config['secret'] ?? null) && strlen($config['secret']) >= 32
        && filter_var($config['to'] ?? null, FILTER_VALIDATE_EMAIL) !== false
        && filter_var($config['from'] ?? null, FILTER_VALIDATE_EMAIL) !== false
        && is_string($config['data_dir'] ?? null) && is_dir($config['data_dir']);
    if (!$gueltig) {
        error_log('Kontaktformular: Konfiguration unvollständig');
        antwort(503, ['error' => MELDUNG['fehler']]);
    }
    return $config;
}

/** Höchstzahl der Einträge je Datei, wie CappedMap in der API. */
const MAX_EINTRAEGE = 10000;

/**
 * Liest eine JSON-Datei im Datenordner, lässt $aendern den Inhalt anpassen und
 * schreibt ihn zurück. Die Sperre hält bis zum Schreiben, so zählen auch
 * gleichzeitige Anfragen richtig. Die Dateinamen stehen fest im Code.
 */
function mit_daten(array $config, string $name, callable $aendern): bool
{
    $datei = fopen($config['data_dir'] . '/' . $name . '.json', 'c+');
    if ($datei === false || !flock($datei, LOCK_EX)) {
        error_log('Kontaktformular: Datendatei nicht verfügbar');
        antwort(500, ['error' => MELDUNG['fehler']]);
    }
    try {
        $daten = json_decode((string) stream_get_contents($datei), true);
        [$daten, $ergebnis] = $aendern(is_array($daten) ? $daten : []);
        if (count($daten) > MAX_EINTRAEGE) {
            $daten = array_slice($daten, -MAX_EINTRAEGE, null, true);
        }
        ftruncate($datei, 0);
        rewind($datei);
        fwrite($datei, (string) json_encode($daten));
        fflush($datei);
        return $ergebnis;
    } finally {
        flock($datei, LOCK_UN);
        fclose($datei);
    }
}

/** Zeitstempel je IP im Zeitfenster. Die IP steht nur als HMAC auf der Platte. */
function erlaubt(array $config, string $art, int $max, int $fenster): bool
{
    $grenze = $config['limits'][$art] ?? [$max, $fenster];
    [$max, $fenster] = [(int) $grenze[0], (int) $grenze[1]];
    $wer = hash_hmac('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? ''), $config['secret']);
    $jetzt = time();
    $aktuell = static fn (mixed $zeit): bool => is_int($zeit) && $zeit > $jetzt - $fenster;
    return mit_daten($config, $art === 'post' ? 'limits-post' : 'limits-challenge', static function (array $alle) use ($wer, $jetzt, $max, $aktuell): array {
        foreach ($alle as $schluessel => $zeiten) {
            $alle[$schluessel] = array_values(array_filter(is_array($zeiten) ? $zeiten : [], $aktuell));
            if ($alle[$schluessel] === []) {
                unset($alle[$schluessel]);
            }
        }
        $ok = count($alle[$wer] ?? []) < $max;
        if ($ok) {
            $alle[$wer][] = $jetzt;
        }
        return [$alle, $ok];
    });
}

/** Wie sortKeys in altcha-lib: Objekte mit sortierten Schlüsseln. */
function kanonisch(mixed $wert): mixed
{
    if (is_array($wert) && !array_is_list($wert)) {
        ksort($wert, SORT_STRING);
        foreach ($wert as $schluessel => $inhalt) {
            $wert[$schluessel] = kanonisch($inhalt);
        }
    }
    return $wert;
}

function signatur(array $parameter, string $secret): string
{
    $json = json_encode(kanonisch($parameter), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    return hash_hmac('sha256', (string) $json, $secret);
}

function neues_raetsel(string $secret): array
{
    $parameter = [
        'algorithm' => 'SHA-256',
        'nonce' => bin2hex(random_bytes(16)),
        'salt' => bin2hex(random_bytes(16)),
        'cost' => RAETSEL_KOSTEN,
        'keyLength' => 32,
        'keyPrefix' => '00',
        'expiresAt' => time() + RAETSEL_GUELTIG,
    ];
    return ['parameters' => kanonisch($parameter), 'signature' => signatur($parameter, $secret)];
}

function ist_hex(mixed $wert, int $max): bool
{
    return is_string($wert) && strlen($wert) <= $max && strlen($wert) % 2 === 0
        && preg_match('/^[0-9a-f]+$/', $wert) === 1;
}

/** Prüft wie verifySolution aus altcha-lib (ohne Schlüssel-Signatur). */
function raetsel_geloest(mixed $altcha, string $secret): ?string
{
    if (!is_array($altcha) || !is_array($altcha['challenge'] ?? null) || !is_array($altcha['solution'] ?? null)) {
        return null;
    }
    $parameter = $altcha['challenge']['parameters'] ?? null;
    $sig = $altcha['challenge']['signature'] ?? null;
    $loesung = $altcha['solution'];
    if (!is_array($parameter) || !is_string($sig) || strlen($sig) > 256) {
        return null;
    }
    // Gleiche Form wie die API (solutionSchema), Ablaufzeit ist Pflicht.
    $form = ($parameter['algorithm'] ?? null) === 'SHA-256'
        && ist_hex($parameter['nonce'] ?? null, 128)
        && ist_hex($parameter['salt'] ?? null, 128)
        && is_int($parameter['cost'] ?? null) && $parameter['cost'] >= 1 && $parameter['cost'] <= 100000
        && is_int($parameter['keyLength'] ?? null) && $parameter['keyLength'] >= 1 && $parameter['keyLength'] <= 64
        && is_string($parameter['keyPrefix'] ?? null) && preg_match('/^[0-9a-f]{1,128}$/i', $parameter['keyPrefix']) === 1
        && is_int($parameter['expiresAt'] ?? null);
    if (!$form || $parameter['expiresAt'] < time()) {
        return null;
    }
    if (!hash_equals(signatur($parameter, $secret), $sig)) {
        return null;
    }
    $zaehler = $loesung['counter'] ?? null;
    $schluessel = $loesung['derivedKey'] ?? null;
    if (!is_int($zaehler) || $zaehler < 0 || $zaehler > 0xffffffff || !ist_hex($schluessel, 256)) {
        return null;
    }
    // Schlüssel ableiten: cost-mal SHA-256 über salt + nonce + Zähler (32 Bit, Big Endian).
    $daten = hex2bin($parameter['salt']) . hex2bin($parameter['nonce']) . pack('N', $zaehler);
    for ($i = 0; $i < $parameter['cost']; $i++) {
        $daten = hash('sha256', $daten, true);
    }
    $abgeleitet = bin2hex(substr($daten, 0, $parameter['keyLength']));
    $praefix = strtolower($parameter['keyPrefix']);
    if (!hash_equals($abgeleitet, $schluessel) || !str_starts_with($abgeleitet, $praefix)) {
        return null;
    }
    return $sig;
}

/** Eine Lösung gilt nur einmal, gemerkt bis zum Ablauf des Rätsels. */
function erstmals_benutzt(array $config, string $sig): bool
{
    $schluessel = hash('sha256', $sig);
    $jetzt = time();
    return mit_daten($config, 'benutzt', static function (array $benutzt) use ($schluessel, $jetzt): array {
        // Abgelaufene Rätsel lehnt die Prüfung ohnehin ab, sie müssen nicht bleiben.
        $benutzt = array_filter($benutzt, static fn (mixed $zeit): bool => is_int($zeit) && $zeit > $jetzt - RAETSEL_GUELTIG);
        if (isset($benutzt[$schluessel])) {
            return [$benutzt, false];
        }
        $benutzt[$schluessel] = $jetzt;
        return [$benutzt, true];
    });
}

/** Felder wie contactRequestSchema in @gt/contracts. */
function pruefen(array $eingabe): array
{
    $fehler = [];
    $text = static fn (string $feld): string => is_string($eingabe[$feld] ?? null) ? trim($eingabe[$feld]) : '';
    $form = $eingabe['form'] ?? null;
    if (!is_string($form) || !array_key_exists($form, FORMULARE)) {
        $fehler[] = ['field' => 'form', 'message' => MELDUNG['fehler']];
    }
    $name = $text('name');
    if ($name === '' || mb_strlen($name) > 100) {
        $fehler[] = ['field' => 'name', 'message' => MELDUNG['pflicht']];
    }
    $telefon = $text('telefon');
    if ($telefon === '' || mb_strlen($telefon) > 40) {
        $fehler[] = ['field' => 'telefon', 'message' => MELDUNG['pflicht']];
    } elseif (preg_match('/^\+?[\d\s()\/-]+$/u', $telefon) !== 1 || strlen((string) preg_replace('/\D/', '', $telefon)) < 6) {
        $fehler[] = ['field' => 'telefon', 'message' => MELDUNG['telefon']];
    }
    $email = $text('email');
    if ($email !== '' && (mb_strlen($email) > 200 || filter_var($email, FILTER_VALIDATE_EMAIL) === false)) {
        $fehler[] = ['field' => 'email', 'message' => MELDUNG['email']];
    }
    $ziel = $eingabe['trainingsziel'] ?? null;
    if ($ziel !== null && !in_array($ziel, ZIELE, true)) {
        $fehler[] = ['field' => 'trainingsziel', 'message' => MELDUNG['ziel']];
    } elseif ($form === 'paket' && $ziel === null) {
        $fehler[] = ['field' => 'trainingsziel', 'message' => MELDUNG['ziel']];
    }
    if (($eingabe['einwilligung'] ?? null) !== true) {
        $fehler[] = ['field' => 'einwilligung', 'message' => MELDUNG['einwilligung']];
    }
    return [$fehler, ['form' => $form, 'name' => $name, 'telefon' => $telefon, 'email' => $email, 'trainingsziel' => $ziel]];
}

function zustellen(array $config, array $anfrage): bool
{
    $titel = FORMULARE[$anfrage['form']];
    $zeilen = [
        'Neue Anfrage über das Formular „' . $titel . '“ auf goldsteinpt.de',
        '',
        'Name: ' . $anfrage['name'],
        'Telefon: ' . $anfrage['telefon'],
        'E-Mail: ' . ($anfrage['email'] === '' ? '(keine)' : $anfrage['email']),
    ];
    if ($anfrage['trainingsziel'] !== null) {
        $zeilen[] = 'Trainingsziel: ' . $anfrage['trainingsziel'];
    }
    array_push(
        $zeilen,
        '',
        'Die Person hat der Verarbeitung ihrer Daten zur Bearbeitung der Anfrage zugestimmt.',
        'Diese Mail ist die einzige Kopie, gespeichert wird nichts.',
    );
    // Betreff und Text kodiert: Zeilenumbrüche aus Eingaben landen nie in den Kopfzeilen.
    $betreff = '=?UTF-8?B?' . base64_encode('Anfrage ' . $titel . ': ' . $anfrage['name']) . '?=';
    $kopf = [
        'From' => 'Goldstein Training <' . $config['from'] . '>',
        'MIME-Version' => '1.0',
        'Content-Type' => 'text/plain; charset=UTF-8',
        'Content-Transfer-Encoding' => 'base64',
    ];
    if ($anfrage['email'] !== '') {
        // Von filter_var geprüft, enthält keine Zeilenumbrüche.
        $kopf['Reply-To'] = $anfrage['email'];
    }
    $text = chunk_split(base64_encode(implode("\r\n", $zeilen)));
    if (isset($config['mail_log'])) {
        // Nur für Tests: statt zu senden in eine Datei schreiben.
        return file_put_contents(
            $config['mail_log'],
            json_encode(['to' => $config['to'], 'subject' => $betreff, 'headers' => $kopf, 'body' => $text]) . "\n",
            FILE_APPEND | LOCK_EX,
        ) !== false;
    }
    // -f setzt den Absender im Umschlag, passend zu SPF der Domain.
    return mail($config['to'], $betreff, $text, $kopf, '-f' . $config['from']);
}

$config = konfiguration();
$methode = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$aktion = is_string($_GET['aktion'] ?? null) ? $_GET['aktion'] : '';

if ($methode === 'GET' && $aktion === 'challenge') {
    if (!erlaubt($config, 'challenge', 30, 60)) {
        antwort(429, ['error' => 'Zu viele Anfragen. Bitte warte kurz.']);
    }
    antwort(200, neues_raetsel($config['secret']));
}

if ($methode !== 'POST' || $aktion !== '') {
    antwort(405, ['error' => 'Nicht erlaubt']);
}

if (!erlaubt($config, 'post', 5, 3600)) {
    antwort(429, ['error' => 'Zu viele Anfragen. Bitte versuche es später erneut.']);
}
$roh = (string) file_get_contents('php://input', false, null, 0, MAX_ANFRAGE + 1);
if (strlen($roh) > MAX_ANFRAGE) {
    antwort(413, ['error' => 'Anfrage zu groß']);
}
$eingabe = json_decode($roh, true, 8);
if (!is_array($eingabe) || array_is_list($eingabe)) {
    antwort(400, ['error' => 'Ungültige Anfrage']);
}

// Honeypot gefüllt: so tun, als hätte es geklappt, aber nichts senden.
$honeypot = $eingabe['website'] ?? '';
if (is_string($honeypot) && trim($honeypot) !== '') {
    antwort(200, ['ok' => true]);
}

$sig = raetsel_geloest($eingabe['altcha'] ?? null, $config['secret']);
if ($sig === null || !erstmals_benutzt($config, $sig)) {
    antwort(400, ['error' => 'Spamschutz nicht bestanden. Bitte lade die Seite neu.']);
}

[$fehler, $anfrage] = pruefen($eingabe);
if ($fehler !== []) {
    antwort(400, ['error' => MELDUNG['fehler'], 'fields' => $fehler]);
}

if (!zustellen($config, $anfrage)) {
    error_log('Kontaktformular: Zustellung fehlgeschlagen');
    antwort(500, ['error' => MELDUNG['fehler']]);
}
antwort(200, ['ok' => true]);
