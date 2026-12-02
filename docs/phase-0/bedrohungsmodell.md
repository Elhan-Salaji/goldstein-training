# Bedrohungsmodell (STRIDE)

Entwurf aus Phase 0. In Phase 0.5 wandert er in `SECURITY.md` und bekommt die Zuordnung zu OWASP ASVS 5.0 (Level 2) und MASVS.

## Was wir schützen

| Wert                                            | Schutzbedarf                               |
| ----------------------------------------------- | ------------------------------------------ |
| Körpergewicht, Körpermaße, Notizen zu Schmerzen | sehr hoch (Gesundheitsdaten, Art. 9 DSGVO) |
| Zugangsdaten, Sessions, 2FA-Geheimnisse         | sehr hoch                                  |
| Admin- und Trainer-Konten                       | sehr hoch (Zugriff auf fremde Daten)       |
| Trainingsdaten, Profile, Social-Inhalte         | hoch                                       |
| Website und Blog                                | mittel (Ruf, SEO)                          |
| Server, Backups, CI-Secrets                     | sehr hoch                                  |

## Vertrauensgrenzen

```
Browser / App  ──(1)──►  Caddy  ──(2)──►  API  ──(3)──►  PostgreSQL
                                           │
                                           ├──(4)──►  Medien-Volume
                                           └──(5)──►  SMTP Hostinger
GitHub Actions ──(6)──►  Hostinger (Deploy per SSH)
Admin-Zugang   ──(7)──►  Server (nur über Tailscale)
```

## Bedrohungen und Gegenmaßnahmen

|                              | Bedrohung                                               | Gegenmaßnahme                                                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **S** Spoofing               | Credential Stuffing, Brute Force auf Login und Reset    | Rate Limits pro IP und pro Konto (Caddy und API), schrittweise Verzögerung, Prüfung gegen geleakte Passwörter per HIBP-k-Anonymität, Passwortregeln nach NIST SP 800-63B (mind. 8 Zeichen, max. 64+, keine Kompositionsregeln) |
|                              | Übernahme von Admin- oder Trainer-Konto                 | TOTP-2FA Pflicht, ohne aktive 2FA-Session keine Admin- oder Trainer-Endpunkte, Wiederherstellungscodes                                                                                                                         |
|                              | Session-Diebstahl                                       | Web: HttpOnly, Secure, SameSite=Lax, kurze Idle-Zeit. App: Token nur im Keychain/Keystore. Widerruf aller Sessions bei Passwortwechsel                                                                                         |
|                              | Gefälschte Mails im Namen der Domain                    | DMARC von `p=none` schrittweise auf `quarantine`, DKIM aktivieren                                                                                                                                                              |
| **T** Tampering              | Fremde Workouts ändern, manipulierte Sync-Pakete        | RLS, Eigentümerprüfung in der API, serverseitige Zod-Validierung, idempotente IDs, Plausibilitätsgrenzen pro Messgröße                                                                                                         |
|                              | Schadcode über Abhängigkeiten                           | Lockfiles, gepinnte Versionen, SBOM, Dependency-Track, OSV-Scanner, Dependabot, nur npm-Registry                                                                                                                               |
|                              | Manipulierte Uploads (Polyglot-Dateien, SVG mit Skript) | Magic-Byte-Prüfung, Neukodierung, kein SVG-Upload, eigene Medien-Domain-Pfade mit `Content-Disposition` und `nosniff`                                                                                                          |
| **R** Repudiation            | Admin bestreitet Änderung, Moderation ohne Nachweis     | `audit_log` nur anhängend, Logins, fehlgeschlagene Logins, Rollen- und Flag-Änderungen, Moderation protokolliert                                                                                                               |
| **I** Information Disclosure | IDOR auf Workouts, Körperdaten, Exporte                 | RLS plus API-Prüfung, automatisierte Tests Nutzer A gegen Nutzer B                                                                                                                                                             |
|                              | Trainer sieht Daten ohne Freigabe                       | Policy prüft aktive Verknüpfung und Einwilligung bei jedem Zugriff                                                                                                                                                             |
|                              | Private Profile im Feed                                 | Feed-Abfrage filtert nach `privacy`, Follow-Status und Blocks                                                                                                                                                                  |
|                              | Standort in Fotos                                       | EXIF/XMP entfernen beim Upload                                                                                                                                                                                                 |
|                              | Gesundheitsdaten in Logs oder Fehlermeldungen           | Log-Filter, strukturierte Logs ohne Request-Bodies, generische Fehlermeldungen                                                                                                                                                 |
|                              | XSS im Blog oder in Kommentaren                         | Ausgabe-Escaping, Rich-Text nur als strukturiertes JSON gespeichert und per Allowlist gerendert, strenge CSP                                                                                                                   |
| **D** Denial of Service      | Upload-Flut, Formular-Spam, teure Abfragen              | Größenlimits, Rate Limits, ALTCHA, Pagination mit Obergrenze, Statement-Timeout in Postgres                                                                                                                                    |
| **E** Elevation of Privilege | Nutzer gibt sich Admin-Rolle                            | Rollen nur über Admin-Endpunkt, Rolle nicht im Client-Token gespeichert, DB-Rolle ohne Rechte auf `user_role` außer über Funktion                                                                                              |
|                              | CSRF auf Cookie-Endpunkte                               | SameSite, Prüfung von `Origin`, kein Zustandsändern per GET                                                                                                                                                                    |
|                              | SSRF über Bild-URLs                                     | Server lädt keine Nutzer-URLs. Der wger-Import läuft als Werkzeug mit fester Allowlist                                                                                                                                         |
|                              | Ausbruch aus Containern                                 | Container ohne Root, schreibgeschütztes Dateisystem, keine Capabilities, Trivy-Scan                                                                                                                                            |

## Infrastruktur und CI

- Server: Firewall nur 80/443 öffentlich, SSH nur über Tailscale mit Schlüssel, automatische Sicherheitsupdates, Härtung per Ansible, Trivy-Scan der Konfiguration.
- Backups: täglich `pg_dump`, mit `age` verschlüsselt, auf die Storage Box. Der private Schlüssel liegt nicht auf dem Server. Wiederherstellung wird monatlich in der CI gegen einen leeren Postgres-Container getestet.
- CI im öffentlichen Repo: Workflows mit minimalen `permissions`, Secrets nur in geschützten Environments, kein `pull_request_target` mit Checkout von Fremd-Code, Actions per Commit-SHA gepinnt.
- Deploy-Schlüssel für Hostinger und Server je eigener, nur mit nötigen Rechten.

## Bewusst offene Risiken (zu bewerten)

- Ein einzelner Server ist ein Single Point of Failure. Ausfall bedeutet Downtime, aber keinen Datenverlust (Backups). Für V1 akzeptabel.
- Der Betrieb hängt an einer Person. Runbooks reduzieren das Risiko bei der Übergabe.
- Dependency-Track überwacht nur, wenn der Mac läuft. Ausgleich durch nächtlichen OSV-Scan in der CI.
