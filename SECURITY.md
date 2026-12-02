# Sicherheit

Goldstein Training speichert Konten, Trainingsdaten und optional Körpermaße echter Menschen. Sicherheit läuft deshalb ab dem ersten Commit mit. Ein Feature gilt erst als fertig, wenn alle Sicherheitsprüfungen der CI grün sind.

## Sicherheitslücke melden

Bitte **kein** öffentliches Issue anlegen. Melde Lücken vertraulich über [„Report a vulnerability“](https://github.com/Elhan-Salaji/goldstein-training/security/advisories/new) im Security-Tab.

- Eingangsbestätigung innerhalb von 3 Werktagen
- Erste Einschätzung innerhalb von 10 Werktagen
- Wir nennen dich nach der Behebung gern als Finder, wenn du möchtest

Bitte teste nur gegen eigene Konten und nie gegen die Live-Seite goldsteinpt.de mit automatisierten Scannern.

## Bedrohungsmodell

Die vollständige STRIDE-Analyse steht in [docs/phase-0/bedrohungsmodell.md](docs/phase-0/bedrohungsmodell.md). Kurzfassung:

| Kategorie              | Größtes Risiko                              | Gegenmaßnahme                                                            |
| ---------------------- | ------------------------------------------- | ------------------------------------------------------------------------ |
| Spoofing               | Übernahme von Admin- oder Trainer-Konten    | 2FA Pflicht, Rate Limits, Prüfung gegen geleakte Passwörter              |
| Tampering              | Fremde Workouts ändern, manipulierte Pakete | RLS, serverseitige Validierung, Lockfile, SBOM, Dependency-Track         |
| Repudiation            | Admin-Aktionen ohne Nachweis                | Audit-Log, nur anhängend                                                 |
| Information Disclosure | IDOR auf Körperdaten, Trainer ohne Freigabe | RLS plus API-Prüfung, IDOR-Tests, Freigabe-Prüfung in jeder Policy       |
| Denial of Service      | Upload- und Formular-Flut                   | Größenlimits, Rate Limits, ALTCHA                                        |
| Elevation of Privilege | Nutzer gibt sich eine Rolle, CSRF           | Rollen nur serverseitig, SameSite und Origin-Prüfung, minimale DB-Rechte |

## Automatische Prüfungen

| Prüfung                                   | Werkzeug                                                                         | Wann                                | Bricht den Build ab                     |
| ----------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------- |
| Geheimnisse vor dem Commit                | gitleaks (Hook)                                                                  | jeder Commit                        | ja, lokal                               |
| Geheimnisse in der Historie               | gitleaks                                                                         | jeder Push und PR                   | ja                                      |
| Geheimnisse beim Push                     | GitHub Secret Scanning mit Push-Schutz                                           | jeder Push                          | ja                                      |
| SAST                                      | CodeQL (security-extended), Semgrep (OWASP Top 10, TypeScript, Secrets, Actions) | jeder Push und PR                   | ja                                      |
| Abhängigkeiten                            | pnpm audit, Trivy                                                                | jeder Push und PR                   | ja, bei hoch und kritisch               |
| Abhängigkeiten nachts                     | OSV-Scanner                                                                      | täglich 03:17 UTC                   | ja, bei jeder bekannten Lücke           |
| Infrastruktur und Container-Konfiguration | Trivy config                                                                     | jeder Push und PR                   | ja, bei hoch und kritisch               |
| Container-Images                          | Trivy image                                                                      | ab Phase 2 (erste eigene Images)    | ja, bei hoch und kritisch               |
| Workflows                                 | zizmor                                                                           | jeder Push und PR                   | ja                                      |
| Shell-Skripte                             | ShellCheck                                                                       | jeder Push und PR                   | ja                                      |
| SBOM                                      | Trivy, CycloneDX                                                                 | jeder Push und PR, Artefakt 30 Tage | nein                                    |
| Dauerhafte Überwachung, Lizenzen          | Dependency-Track v5, lokal                                                       | täglich (launchd)                   | nein, Mitteilung                        |
| DAST                                      | OWASP ZAP Baseline                                                               | ab Phase 1 gegen Staging            | ja, bei FAIL-Regeln in `.zap/rules.tsv` |

## Lieferkette

- **Lockfile und feste Versionen:** `pnpm-lock.yaml` ist committet, Abhängigkeiten stehen ohne `^` oder `~` in den `package.json`. Actions sind per Commit-SHA gepinnt, Container per Digest. GitHub lässt im Repo nur Actions von GitHub und `pnpm/action-setup` zu und verlangt SHA-Pins.
- **Wartezeit:** pnpm installiert neue Versionen erst nach sieben Tagen (`minimumReleaseAge`). Dependabot wartet genauso lange.
- **Ausnahme für Sicherheitspatches:** Ist ein Patch jünger als sieben Tage, kommt genau diese Version mit Advisory-ID und Datum in `minimumReleaseAgeExclude`. Der Eintrag fliegt raus, sobald die Frist vorbei ist. Beispiel: `cross-spawn@7.1.2` für GHSA-ghv9-86vm-4v8m.
- **Vertrauen:** `trustPolicy: no-downgrade` verhindert Versionen mit weniger Herkunftsnachweisen als ihre Vorgänger. `blockExoticSubdeps` lässt keine Pakete aus Git oder Tarball-URLs zu. Install-Skripte laufen nur nach Freigabe in `allowBuilds`.
- **Updates:** Dependabot für npm, GitHub Actions und Docker Compose, wöchentlich. Sicherheitsupdates sofort.
- **Hinweis zum Lockfile:** pnpm 12 schreibt ein Lockfile mit zwei YAML-Dokumenten. Jeder Scanner wurde geprüft, ob er alle Pakete findet (OSV-Scanner 204, pnpm audit 204, Trivy 187 mit Dev-Abhängigkeiten). Ein neuer Scanner kommt nur nach derselben Prüfung dazu.

## Geheimnisse

- Nie im Repository. Lokal in `.env` (ignoriert), Vorlage in `.env.example`.
- In der CI nur über GitHub Environments mit Schutzregeln, nie in Workflows, die Code aus Forks ausführen.
- Auf dem Server über Umgebungsvariablen aus einer Datei, die nur der Dienstnutzer lesen darf.
- API-Schlüssel für lokale Werkzeuge im macOS-Schlüsselbund.

## Stand ASVS 5.0 (Ziel Level 2)

Status: **umgesetzt**, **geplant** (mit Phase), **teilweise**, **nicht anwendbar**.

| Kapitel                                 | Status                 | Umsetzung                                                                                                                                        |
| --------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| V1 Encoding and Sanitization            | geplant, Phase 2 bis 3 | Ausgabe-Escaping in Astro und React, Rich-Text als JSON mit Allowlist, parametrisierte Abfragen über Drizzle                                     |
| V2 Validation and Business Logic        | geplant, Phase 2       | Zod-Schemas aus `packages/contracts` im Server, Plausibilitätsgrenzen pro Messgröße                                                              |
| V3 Web Frontend Security                | geplant, Phase 1       | CSP mit Hashes, HSTS, nosniff, Referrer-Policy, Permissions-Policy, Cookies mit HttpOnly/Secure/SameSite                                         |
| V4 API and Web Service                  | geplant, Phase 2       | CORS nur für goldsteinpt.de, Methoden-Allowlist, OpenAPI aus Schemas                                                                             |
| V5 File Handling                        | geplant, Phase 2       | ADR 0013: Magic Bytes, Neukodierung, Metadaten entfernen, getrennter Speicher                                                                    |
| V6 Authentication                       | geplant, Phase 2       | ADR 0005: Better Auth, Argon2id, HIBP, NIST-Passwortregeln, TOTP-Pflicht für Admin und Trainer                                                   |
| V7 Session Management                   | geplant, Phase 2       | ADR 0006: serverseitige Sessions, Widerruf bei Passwortwechsel, frische Session für sensible Aktionen                                            |
| V8 Authorization                        | geplant, Phase 2       | ADR 0007: RLS plus API-Prüfung, IDOR-Tests                                                                                                       |
| V9 Self-contained Tokens                | nicht anwendbar        | keine JWTs, Sessions sind opake Tokens. Wird neu bewertet, falls JWTs dazukommen                                                                 |
| V10 OAuth and OIDC                      | geplant, Phase 2 und 6 | Google- und Apple-Login als OAuth-Client mit PKCE und state über Better Auth                                                                     |
| V11 Cryptography                        | geplant, Phase 2       | kein eigenes Krypto, Argon2id, TLS über Caddy, verschlüsselte Backups mit age                                                                    |
| V12 Secure Communication                | geplant, Phase 1 bis 2 | TLS 1.2+ überall, HSTS, App ohne Klartext-HTTP                                                                                                   |
| V13 Configuration                       | teilweise              | umgesetzt: Geheimnisse nicht im Repo, gepinnte Abhängigkeiten, minimale CI-Rechte, Dependency-Track nur lokal. Geplant: Server-Härtung (Phase 2) |
| V14 Data Protection                     | geplant, Phase 2       | Gesundheitsdaten getrennt, Einwilligung, keine sensiblen Daten in Logs, Datenexport und Löschung                                                 |
| V15 Secure Coding and Architecture      | teilweise              | umgesetzt: SBOM, Dependency-Track, Abhängigkeitsprüfung, SAST. Geplant: Dokumentation gefährlicher Funktionen pro Modul                          |
| V16 Security Logging and Error Handling | geplant, Phase 2       | Audit-Log, strukturierte Logs ohne Gesundheitsdaten, Alarm bei auffälligen Logins                                                                |
| V17 WebRTC                              | nicht anwendbar        | keine Echtzeit-Kommunikation                                                                                                                     |

## Stand MASVS 2.1

| Kategorie        | Status                 | Umsetzung                                                                                                                     |
| ---------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| MASVS-STORAGE    | geplant, Phase 4       | Token nur in expo-secure-store, lokale SQLite ohne Zugangsdaten, keine sensiblen Daten in Logs oder Backups des Geräts        |
| MASVS-CRYPTO     | geplant, Phase 4       | nur Plattform-Krypto, kein eigenes                                                                                            |
| MASVS-AUTH       | geplant, Phase 4       | Login über die API, optional Biometrie zum Entsperren, Logout widerruft die Session                                           |
| MASVS-NETWORK    | geplant, Phase 4       | nur HTTPS, ATS auf iOS, Network Security Config auf Android. Certificate Pinning wird in Phase 4 bewertet                     |
| MASVS-PLATFORM   | geplant, Phase 4       | Deep Links validiert, keine WebViews mit fremden Inhalten                                                                     |
| MASVS-CODE       | geplant, Phase 4       | aktuelle Expo-SDK, Abhängigkeitsprüfung wie oben, Release-Builds ohne Debug-Funktionen                                        |
| MASVS-RESILIENCE | bewusst offen          | Root-/Jailbreak-Erkennung und Obfuskation schützen hier keine Geschäftsgeheimnisse. Neu bewerten, wenn ein Bezahlmodell kommt |
| MASVS-PRIVACY    | geplant, Phase 4 und 6 | Datenminimierung, Einwilligungen, Store-Angaben, kein Tracking                                                                |

## Vorfälle

Entwurf, wird vor dem Livegang finalisiert:

1. **Erkennen:** Meldung über den Security-Tab, Alarm aus Logs, Mitteilung von Dependency-Track.
2. **Eindämmen:** betroffene Sessions widerrufen, Schlüssel rotieren, notfalls API in den Wartungsmodus.
3. **Bewerten:** Welche Daten, wie viele Personen, Gesundheitsdaten betroffen?
4. **Melden:** Bei Risiko für Betroffene meldet Furkan als Verantwortlicher innerhalb von 72 Stunden an den Landesbeauftragten für Datenschutz Baden-Württemberg (Art. 33 DSGVO). Bei hohem Risiko werden Betroffene informiert (Art. 34). Elhan liefert die technischen Fakten.
5. **Aufarbeiten:** Ursache beheben, Test ergänzen, kurzer Bericht im Repo unter `docs/incidents/`.

## Bewusst offene Punkte

- Ein einzelner Server ist ein Single Point of Failure (Ausfall, kein Datenverlust).
- Dependency-Track überwacht nur, wenn der Mac läuft. Ausgleich: nächtlicher OSV-Scan und Dependabot-Alerts.
- Ein externer Penetrationstest ist vor dem Livegang empfohlen, aber noch nicht beauftragt.
