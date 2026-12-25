# Website live schalten

Die neue Website ersetzt das WordPress auf goldsteinpt.de. Sie läuft auf dem eigenen Server (ADR 0017), die Kontaktformulare gehen über Caddy an die API. Mail und Domain bleiben bei Hostinger. Das WordPress dort bleibt nach dem Livegang noch vier Wochen als Rückweg unberührt, danach wird es gelöscht, in jedem Fall vor der Kündigung.

Die Reihenfolge und die Werte fürs DNS stehen im Umschaltplan von [ADR 0017](../adr/0017-website-auf-dem-server.md).

Voraussetzungen:

- Furkan hat Website und Rechtstexte (`apps/website/src/content/legal/README.md`) auf Staging freigegeben.
- Die Einrichtung in [server.md](server.md), Abschnitt „Upload der Website“, ist erledigt, `WEBSITE_ZIEL` steht auf `server`.
- In `api.env` steht das SMTP-Passwort, eine Testmail über die API ist angekommen.
- Elhan hat dem Termin zugestimmt.

## 1. Sicherung des alten Stands

hPanel → Websites → goldsteinpt.de → Dateien → Sicherungen: neue Sicherung von Dateien und Datenbank anlegen, beide Teile herunterladen und außerhalb des Repos aufheben.

## 2. Hochladen, noch ohne DNS

1. GitHub → Actions → Website live → Run workflow (Branch `main`): `vor_dns` an, `mit_app` aus.
2. Die Umgebung `production` fragt nach der Freigabe.
3. Der Workflow prüft danach über die IPv4 des Servers (`tools/staging/pruefen.sh`, mit `--insecure`, weil das Zertifikat erst nach dem DNS kommt). IPv6 vom Mac aus prüfen, die Runner von GitHub haben keines ([server.md](server.md), „Website, Staging und TLS“).

## 3. Livegang

1. Restlaufzeit des Zertifikats auf dem alten goldsteinpt.de notieren. Sie begrenzt den Rückweg.
2. In hPanel bei `@` den A- **und** den AAAA-Eintrag auf den Server ändern.
3. Zeigen die Nameserver die neuen Werte: in `/srv/goldstein/.env` `LIVE_TLS=force_automate` setzen, dann `./deploy.sh --tls`.
4. `tools/staging/pruefen.sh https://goldsteinpt.de` über IPv4 und IPv6, mit `PRUEFE_CADDY=1`.
5. Formular auf der Startseite und auf /mein-angebot/ selbst absenden, Mail bei info@goldsteinpt.de prüfen (auch im Spam-Ordner).
6. Die Repository-Variable `WEBSITE_LIVE_AUF_SERVER` auf `ja` setzen. Ab dann prüft die Überwachung auch Website, Formular und deren Zertifikate.
7. Google Search Console: Sitemap `https://goldsteinpt.de/sitemap_index.xml` neu einreichen.

## Web-App unter /app

Erst mit Freigabe des Aufsichtsrats und erst, wenn die Sicherung des Servers läuft: Workflow **Website live** mit `mit_app` an. Damit kommt die Web-App unter /app dazu und der Menüpunkt APP erscheint.

Ein Lauf ohne `mit_app` lässt ein vorhandenes `/app` unverändert stehen, baut die Website aber ohne den Menüpunkt APP. Nach der Veröffentlichung der App deshalb `mit_app` anlassen. Entfernen lässt sich `/app` nur von Hand auf dem Server.

## Zurück

- **Neuer Stand fehlerhaft:** den letzten guten Stand erneut ausliefern, also den Fehler auf `main` zurücknehmen und den Workflow starten.
- **Zurück zum alten WordPress:** in hPanel A und AAAA bei `@` auf die alten Werte setzen (ADR 0017, Tabelle „DNS am Umschalttag“). Das geht in den vier Wochen nach dem Livegang, solange das alte Zertifikat gilt.

## Löschen bei Hostinger

Vor der Kündigung wird bei Hostinger gelöscht, was Personendaten enthält oder enthalten kann. Jeder Schritt braucht die Freigabe des Aufsichtsrats und einen Beleg: Datum, wer, was, Bildschirmfoto oder Ausgabe ohne Personendaten.

Die Datenbank des alten WordPress enthält die Anfragen aus den Avada-Formularen mit Namen, Telefonnummern und IP-Adressen. Ohne Zweck dürfen sie nicht liegen bleiben (Art. 5 Abs. 1 lit. e DSGVO). Vorher entscheidet Furkan, ob er alte Anfragen noch braucht. Wenn ja, exportiert er sie und legt sie zu seinen Kundenunterlagen.

| Was                                                                                                                   | Wann                                                                                             | Beleg                             |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------- |
| WordPress: Dateien, Datenbank, der Ordner `~/wordpress-alt-…`, falls vorhanden, und die heruntergeladenen Sicherungen | vier Wochen nach dem Livegang                                                                    | hPanel ohne Datenbank und Dateien |
| Staging-Kopie `domains/goldsteinpt.de/public_html/staging`                                                            | nach Umschaltplan Schritt 4                                                                      | `ls` des Webroots                 |
| `~/goldstein-kontakt` samt Zählern und `mail_log`                                                                     | nach dem Livegang                                                                                | `ls -a ~`                         |
| Sicherungen in hPanel                                                                                                 | unmittelbar vor der Kündigung                                                                    | Liste der Sicherungen             |
| Postfächer                                                                                                            | nach dem Umzug der Mails und einer Woche ohne Störung ([umzug-hostinger.md](umzug-hostinger.md)) | Liste der Postfächer              |

Ab der ersten Zeile gibt es keinen Weg zurück zum WordPress mehr.
