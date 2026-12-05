# Umzug von Hostinger: Website, E-Mail und Domain

Für das Ende des Hostinger-Vertrags 2027 (#119). Ziel: Website, Postfächer und die Domain goldsteinpt.de ziehen zum Anbieter des App-Servers, entweder **netcup Webhosting 1000** oder **Hetzner Webhosting** (Preise in [kosten.md](../phase-0/kosten.md)). Der App-Server selbst bleibt, wo er ist.

Zeitplan: Vorbereitung 4 bis 6 Wochen vor Vertragsende, Umzug an einem ruhigen Tag unter der Woche. Aufwand etwa 2 bis 3 Stunden, dazu Wartezeit auf den Domain-Transfer. Hostinger erst kündigen, wenn eine Woche lang alles läuft.

## Stand bei Hostinger (Dezember 2026)

| Eintrag                                         | Wert                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| Nameserver                                      | ns1/ns2.dns-parking.com                                                         |
| `goldsteinpt.de` A / AAAA                       | Webspace bei Hostinger                                                          |
| `www`                                           | zeigt auf goldsteinpt.de                                                        |
| `staging`                                       | Webspace bei Hostinger (Ordner `public_html/staging`)                           |
| `api` A / AAAA                                  | App-Server (kommt beim Start dazu)                                              |
| MX                                              | mx1.hostinger.com (5), mx2.hostinger.com (10)                                   |
| TXT                                             | SPF `include:_spf.mail.hostinger.com ~all`, Google-Search-Console-Verifizierung |
| `_dmarc` TXT                                    | `p=none`                                                                        |
| DKIM und Mail-Einrichtung (`autodiscover` usw.) | in hPanel nachsehen                                                             |

Die Tabelle stammt aus der Analyse vom Dezember 2026. Maßgeblich ist, was am Umzugstag in hPanel steht (Schritt 3).

## Vorbereitung

1. **Vertragsende** steht in #119, die automatische Verlängerung ist aus.
2. **Webhosting beim neuen Anbieter bestellen** (nach Freigabe der Kosten durch Furkan). Die enthaltene Domain nicht neu registrieren, sie kommt per Transfer.
3. **DNS-Zone in hPanel sichern:** alle Einträge mit Typ, Name, Wert und Priorität als Screenshot oder Export ablegen, vor allem den TXT-Eintrag der Search Console und die DKIM-Einträge.
4. **TTL senken:** In hPanel bei allen Einträgen die TTL auf 300 Sekunden setzen, mindestens 24 Stunden vor dem Umzug. Dann wirken Änderungen am Umzugstag schnell.
5. **Postfächer beim neuen Anbieter anlegen:** `info@`, `noreply@`, `review@` und alle weiteren, die Furkan nutzt. Passwörter in den Passwort-Manager.
6. **Zone beim neuen Anbieter vorbereiten** (wirkt erst nach dem Transfer):
   - `goldsteinpt.de` und `www`: A/AAAA auf den neuen Webspace
   - `staging`: auf den neuen Webspace oder vorerst weglassen
   - `api`: A/AAAA unverändert auf den App-Server
   - MX, SPF und DKIM: die Werte, die der neue Anbieter vorgibt. DMARC mit `p=none` übernehmen, nach vier Wochen ohne Probleme auf `p=quarantine` setzen.
   - TXT der Search Console: unverändert übernehmen
7. **Deploy vorbereiten:** In `website-live.yml` und `staging.yml` SSH-Port und Zielordner an den neuen Webspace anpassen (PR), neuen SSH-Schlüssel anlegen, Secrets in den Umgebungen `production` und `staging` tauschen.
8. **Kontaktformular auf die API umstellen:** Die API hat dieselben Endpunkte (ADR 0014). Im Workflow `PUBLIC_CONTACT_ENDPOINT=https://api.goldsteinpt.de/kontakt` setzen, `kontakt.php` und die zwei Regeln in `.htaccess` löschen, `~/goldstein-kontakt` bei Hostinger entfernen. Die CSP erlaubt die API schon.

## Umzugstag

1. **Website auf den neuen Webspace deployen** (Workflow mit den neuen Secrets) und über die Vorschau-Adresse des Anbieters prüfen.
2. **Alte Mails kopieren**, zum Beispiel mit imapsync im Container. Passwörter nur über Dateien übergeben (`--passfile1`, `--passfile2`), nie in der Befehlszeile:
   ```sh
   docker run --rm -v "$PWD/passwoerter:/p:ro" gilleslamiral/imapsync imapsync \
     --host1 imap.hostinger.com --user1 info@goldsteinpt.de --passfile1 /p/alt \
     --host2 <IMAP-Server des neuen Anbieters> --user2 info@goldsteinpt.de --passfile2 /p/neu
   ```
   Für jedes Postfach einmal. Den Ordner `passwoerter` danach löschen.
3. **Domain-Transfer:** In hPanel den Transfer-Code (AuthInfo) holen, beim neuen Anbieter den Transfer starten. Bei .de meist in Minuten bis wenigen Stunden erledigt. Inhaber bleibt Furkan.
4. **Prüfen**, sobald die neuen Nameserver antworten:
   - https://goldsteinpt.de, alle Seiten, Kontaktformular mit Testanfrage
   - https://api.goldsteinpt.de/health und die App
   - Mail an und von `info@`, Kopfzeilen einer Mail an ein Gmail-Konto: `spf=pass`, `dkim=pass`
   - App-Mails: Registrierung mit einer Testadresse, die Bestätigung muss ankommen
   - Search Console meldet die Domain weiter als bestätigt
5. **Mails nochmal synchronisieren** (Schritt 2 wiederholen), damit nichts fehlt, was während der Umstellung bei Hostinger ankam.

## App-Server anpassen

- `SMTP_URL` in `/srv/goldstein/api.env` auf den Mailserver und das `noreply@`-Postfach beim neuen Anbieter, dann `docker compose up -d api`. Die Alarm-Mails der Sicherung (`sicherung/melden.sh`) nutzen denselben Zugang.

## Danach

1. Eine Woche beobachten: Kommen Anfragen und Mails an, laufen Deploy und Sicherung?
2. **Datenschutzerklärung und Verzeichnis:** Hostinger durch den neuen Anbieter ersetzen (Anschrift, Vertrag zur Auftragsverarbeitung abschließen). Das Impressum bleibt.
3. **Altes WordPress löschen:** Die WordPress-Datenbank enthält die Anfragen aus den Avada-Formularen mit Namen, Telefonnummern und IP-Adressen. Nach dem Umzug gibt es keinen Grund, sie aufzuheben. Sicherungen aus hPanel und den Ordner `~/wordpress-alt-…` löschen, bevor der Vertrag endet.
4. Hostinger kündigen.
5. Runbooks `staging.md` und `website-live.md` auf den neuen Anbieter umschreiben.

## Zurück

Solange der Hostinger-Vertrag läuft, ist der Weg zurück einfach: beim neuen Anbieter die Einträge für Website und Mail wieder auf Hostinger zeigen lassen. Der Domain-Transfer muss dafür nicht zurück. Deshalb Hostinger erst kündigen, wenn alles eine Woche lang läuft.
