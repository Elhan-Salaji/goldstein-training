# 0006: Sessions: Cookies im Web, Secure Storage in der App

**Status:** Vorgeschlagen

## Kontext

Vorgabe: kurze Laufzeit, Rotation, Widerruf bei Logout und Passwortwechsel, im Web HttpOnly-, Secure- und SameSite-Cookies, in der App nur Keychain bzw. Keystore.

## Entscheidung

Serverseitige Sessions (opake Tokens, in der Datenbank gespeichert).

- **Web:** Cookie mit `HttpOnly`, `Secure`, `SameSite=Lax`, Host `api.goldsteinpt.de`. Website und API teilen die registrierte Domain, deshalb zählt die Anfrage als same-site. CORS erlaubt nur `https://goldsteinpt.de` mit Credentials.
- **App:** dasselbe Token, gespeichert mit expo-secure-store (Keychain/Keystore), gesendet als Bearer-Header.
- **Laufzeit:** Idle-Timeout 30 Minuten im Web, absolute Laufzeit 7 Tage (Web) bzw. 30 Tage (App, mit Rotation bei Verlängerung).
- **Widerruf:** Logout löscht die Session. Passwortwechsel, 2FA-Änderung und Rollenwechsel löschen alle Sessions des Nutzers.

## Konsequenzen

- Kein Token im JavaScript-Speicher des Browsers.
- Jede Anfrage braucht einen DB-Lookup für die Session. Bei unserer Größe kein Problem, später mit Cache lösbar.
- Die Laufzeiten sind Vorschläge und kommen in `SECURITY.md` mit ASVS-Bezug.

## Verworfen

- **JWT mit Refresh-Rotation:** Widerruf vor Ablauf braucht ohnehin eine Sperrliste in der Datenbank.
