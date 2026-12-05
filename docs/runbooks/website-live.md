# Website live schalten

Die neue Website ersetzt das WordPress auf goldsteinpt.de. Sie läuft auf demselben Hostinger-Paket, DNS und Mail bleiben unverändert. Bis der API-Server läuft, schickt ein kleines PHP-Skript (`apps/website/public/kontakt.php`) die Kontaktanfragen per Mail an info@goldsteinpt.de.

Voraussetzungen: Furkan hat die Website und die Rechtstexte (`apps/website/src/content/legal/README.md`) auf Staging freigegeben, der Menüpunkt APP ist ausgeblendet (`APP_LIVE = false` in `apps/website/src/data/site.ts`), Elhan hat dem Termin zugestimmt.

## 1. Sicherung

1. hPanel → Websites → goldsteinpt.de → Dateien → Sicherungen: neue Sicherung von Dateien und Datenbank anlegen.
2. Beide Teile herunterladen und außerhalb des Repos aufheben, bis die neue Seite mindestens vier Wochen problemlos läuft.

## 2. Konfiguration fürs Kontaktformular

Per SSH (Zugang wie in [staging.md](staging.md)):

```sh
mkdir -m 700 ~/goldstein-kontakt ~/goldstein-kontakt/daten
cd ~/goldstein-kontakt
php -r '$c = ["secret" => bin2hex(random_bytes(32)), "to" => "info@goldsteinpt.de", "from" => "info@goldsteinpt.de", "data_dir" => getcwd() . "/daten"];
file_put_contents("config.php", "<?php\nreturn " . var_export($c, true) . ";\n"); chmod("config.php", 0600);'
php -r 'var_dump(is_array(require "config.php"));'
```

Das Geheimnis entsteht auf dem Server, steht in keiner Befehlszeile und verlässt den Server nicht. `from` muss ein Postfach der Domain sein, sonst stellt Hostinger nicht zu.

Für einen Test auf Staging dieselbe Datei als `staging.php` anlegen, mit eigenem Geheimnis und eigenem `data_dir`. Mit dem Eintrag `'mail_log' => '<Pfad>'` schreibt das Skript Mails in eine Datei statt sie zu senden. Nach dem Test die Datei wieder löschen, sonst meldet Staging Besuchern einen Versand, der nie ankommt.

## 3. WordPress aus dem Webroot verschieben

Nichts wird gelöscht. Die Datenbank bleibt unberührt.

```sh
cd ~/domains/goldsteinpt.de/public_html
alt=~/wordpress-alt-$(date +%F)
mkdir -m 700 "$alt"
mv .htaccess index.php license.txt readme.html __MACOSX wp-* xmlrpc.php "$alt"/
ls -A   # erwartet: nur noch staging (und eventuell .well-known)
```

Ab hier zeigt goldsteinpt.de einen Fehler, bis Schritt 4 durch ist. Zeitbedarf etwa 5 Minuten.

## 4. Deploy

1. GitHub → Actions → Website live → Run workflow (Branch `main`). Eingabe `mit_app` beim ersten Mal **aus** lassen. Erst wenn api.goldsteinpt.de läuft ([server.md](server.md)), den Workflow mit `mit_app` an wiederholen: Dann kommt die Web-App unter /app dazu und der Menüpunkt APP erscheint.
2. Die Umgebung `production` fragt nach der Freigabe. Im Log stehen vor dem Hochladen die Dateien, die gelöscht würden. Erwartet: keine.
3. Der Workflow prüft danach Statuscodes, Weiterleitungen, Header und das Kontaktformular (`tools/staging/pruefen.sh https://goldsteinpt.de`).

## 5. Nach dem Deploy

1. Formular auf der Startseite und auf /mein-angebot/ einmal selbst absenden, Mail bei info@goldsteinpt.de prüfen (auch im Spam-Ordner).
2. hPanel → Leistung: LiteSpeed-Cache und, falls aktiv, CDN-Cache leeren.
3. Google Search Console: Sitemap `https://goldsteinpt.de/sitemap_index.xml` neu einreichen.
4. Die alte Telefonnummer steht danach nirgends mehr.

## Nach vier Wochen: WordPress aufräumen

Läuft die neue Website vier Wochen ohne Probleme, braucht es das alte WordPress nicht mehr. Seine Datenbank enthält die Anfragen aus den Avada-Formularen mit Namen, Telefonnummern und IP-Adressen. Ohne Zweck dürfen sie nicht liegen bleiben (Art. 5 Abs. 1 lit. e DSGVO).

1. Furkan entscheidet, ob er alte Anfragen noch braucht. Wenn ja, exportiert er sie und legt sie zu seinen Kundenunterlagen.
2. Mit seinem OK: in hPanel die WordPress-Datenbank löschen, den Ordner `~/wordpress-alt-<Datum>` löschen und die heruntergeladenen Sicherungen vernichten.

Ab dann gibt es keinen Weg zurück zum WordPress mehr.

## Zurück zum WordPress

```sh
cd ~/domains/goldsteinpt.de/public_html
find . -mindepth 1 -maxdepth 1 ! -name staging ! -name .well-known -exec rm -rf {} +
mv ~/wordpress-alt-<Datum>/* ~/wordpress-alt-<Datum>/.htaccess .
```

Danach LiteSpeed-Cache leeren. Die Datenbank war nie betroffen.

## Einrichtung des Workflows (einmalig)

1. Eigenes Schlüsselpaar: `ssh-keygen -t ed25519 -N "" -C goldstein-live-deploy -f ~/.ssh/goldstein_live_deploy`, öffentlichen Teil in hPanel unter SSH-Zugang eintragen.
2. GitHub-Umgebung `production` anlegen: nur Branch `main`, Freigabe durch Elhan.
3. Secrets in der Umgebung: `LIVE_SSH_KEY`, `LIVE_SSH_HOST`, `LIVE_SSH_USER`, `LIVE_KNOWN_HOSTS` (Werte wie bei Staging, nur mit dem neuen Schlüssel).

## Später: Umstellung auf die API

Sobald api.goldsteinpt.de läuft, baut der Workflow mit `PUBLIC_CONTACT_ENDPOINT=https://api.goldsteinpt.de/kontakt`. Dann `kontakt.php` und die beiden Regeln in `.htaccess` löschen, `~/goldstein-kontakt` auf dem Server entfernen.
