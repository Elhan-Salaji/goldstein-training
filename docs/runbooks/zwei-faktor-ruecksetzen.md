# Zwei-Faktor zurücksetzen

Für Konten, deren Inhaber weder Authenticator noch Ersatzcodes hat.

## Ablauf

1. Anfrage nur von der Kontoadresse annehmen. Sie allein genügt nicht.
2. Furkan bestätigt die Identität per Rückruf an eine schon bekannte Nummer oder persönlich, ohne Ausweiskopie. Betrifft es ihn, prüft Elhan. Im Zweifel ablehnen.

   Das Skript erst nach bestandener Prüfung starten, während der Rückruf oder das Treffen noch läuft. Die Verbindung bleibt bestehen, bis Zwei-Faktor neu eingerichtet ist.

   Vorher nach der Sicherheit des Postfachs fragen: Wurde das Passwort dort geändert, gibt es fremde Anmeldungen? Der neue Zugang läuft über dieses Postfach.

3. Elhan entzieht Trainer- und Adminrolle und beendet alle Sitzungen.
4. Elhan löscht per Skript Geheimnis und Ersatzcodes, nie per Hand-SQL. Danach setzt der Nutzer sein Passwort neu.
5. Der Nutzer richtet Zwei-Faktor neu ein und bestätigt das im selben Rückruf. Erst dann Rollen zurückgeben.
6. Datum, Konto-ID, Prüfweg und Beteiligte protokollieren (ein Jahr), Nutzer per E-Mail informieren.

Das Skript erledigt die Schritte 3, 4 und 6 in einem Lauf.

## Aufruf auf dem Server

Alle Befehle in `/srv/goldstein`. Zuerst ansehen, was passieren würde; dabei ändert sich nichts:

```sh
docker compose run --rm werkzeug node scripts/zwei-faktor-ruecksetzen.ts <Adresse oder Konto-ID>
```

Konto-ID und Rollen prüfen und die Rollen notieren. Dann ausführen. Im Befehl steht nur noch die Konto-ID, keine Adresse:

```sh
docker compose run --rm \
  --env-from-file <(grep -E '^(SMTP_URL|MAIL_FROM|CONTACT_TO)=' api.env) werkzeug \
  node scripts/zwei-faktor-ruecksetzen.ts <Konto-ID> \
  --ausfuehren <Konto-ID> --durch Elhan --geprueft-durch Furkan --pruefweg rueckruf
```

`--pruefweg` ist `rueckruf` oder `persoenlich`. Der Befehl (bash) reicht aus `api.env` nur die drei Angaben für die Mail an den Container, die Werte stehen weder im Befehl noch in der Historie. Antworten auf die Mail gehen an `CONTACT_TO`.

Nach dem Zurücksetzen wartet das Skript einige Sekunden und entfernt Sitzungen oder ein Passwort, die eine schon laufende Anfrage noch geschrieben hat. Meldet es das, den Nutzer danach fragen.

Danach setzt der Nutzer über „Passwort vergessen“ ein neues Passwort, meldet sich an und richtet Zwei-Faktor neu ein.

Meldet das Skript, dass die Mail nicht verschickt wurde, ist das Konto trotzdem zurückgesetzt. Den Nutzer dann von Hand informieren. Ein zweiter Lauf würde auch ein inzwischen neu gesetztes Passwort wieder löschen.

## Rollen zurückgeben

Erst nach Schritt 5. Vorher das Skript ohne `--ausfuehren` aufrufen und „Zwei-Faktor: an“ prüfen:

```sh
docker compose run --rm werkzeug node scripts/zwei-faktor-ruecksetzen.ts <Konto-ID>
```

Dann:

```sh
docker compose run --rm werkzeug node scripts/role.ts grant <Adresse> admin
docker compose run --rm werkzeug node scripts/role.ts grant <Adresse> trainer
```

Nur die Rollen vergeben, die das Konto vorher hatte. War es der letzte Admin, warnt das Skript; bis zur Rückgabe kann niemand moderieren. Der Weg über `role.ts` bleibt offen, weil er am Server hängt und nicht an einem Admin-Konto.
