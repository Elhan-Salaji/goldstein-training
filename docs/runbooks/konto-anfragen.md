# Anfragen zu Konten

Alle Befehle in `/srv/goldstein`, mit bash. Eine Anfrage nur von der Kontoadresse annehmen.

Die Adresse steht in jedem Befehl zweimal, als Schutz gegen Tippfehler.

## Konto löschen

```sh
docker compose run --rm werkzeug node scripts/konto-loeschen.ts <Adresse> <Adresse>
```

Ist das Konto gesperrt, braucht das Skript zusätzlich den Schlüssel für den Abdruck der Adresse, sonst bricht es ab, ohne etwas zu löschen. Der Wert steht weder im Befehl noch in der Historie:

```sh
docker compose run --rm --env-from-file <(grep -E '^BETTER_AUTH_SECRET=' api.env) werkzeug \
  node scripts/konto-loeschen.ts <Adresse> <Adresse>
```

Der Abdruck gilt ein Jahr. Nach einem Wechsel von `BETTER_AUTH_SECRET` passen vorhandene Abdrücke nicht mehr.

## Abdruck löschen (Beschwerde oder Widerspruch)

Erst wenn über die Beschwerde oder den Widerspruch zugunsten der Person entschieden ist:

```sh
docker compose run --rm --env-from-file <(grep -E '^BETTER_AUTH_SECRET=' api.env) werkzeug \
  node scripts/sperrabdruck-loeschen.ts <Adresse> <Adresse>
```

Danach kann sich die Adresse wieder registrieren. Das Ergebnis der Person mitteilen.

## Datenexport

Für Konten, die ihre Daten nicht selbst laden können, etwa gesperrte.

1. Exportieren. Die Datei gehört dem angemeldeten Benutzer und ist nur für ihn lesbar:

   ```sh
   mkdir -m 700 -p export
   docker compose run --rm --user "$(id -u):$(id -g)" -v "$PWD/export:/export" werkzeug \
     node scripts/konto-export.ts <Adresse> <Adresse> /export/<Name>.json
   ```

2. Auf den Mac holen und auf dem Server löschen:

   ```sh
   scp <server>:/srv/goldstein/export/<Name>.json .
   ssh <server> rm /srv/goldstein/export/<Name>.json
   ```

3. Mit AES-256 verschlüsseln (7-Zip, `brew install sevenzip`), das Passwort fragt das Programm ab:

   ```sh
   7zz a -tzip -mem=AES256 -p <Name>.zip <Name>.json
   ```

4. Das ZIP an die Kontoadresse schicken, das Passwort auf einem anderen Weg, etwa am Telefon unter einer schon bekannten Nummer.
5. `<Name>.json` und `<Name>.zip` löschen, auch aus dem Papierkorb.

Der Export enthält Bilder nur als Angaben, nicht als Dateien. Fragt die Person danach, die Dateien aus dem Medienordner gesondert übergeben.
