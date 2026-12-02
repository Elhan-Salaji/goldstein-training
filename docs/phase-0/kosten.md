# Kosten und Betrieb

Alle Preise netto ohne Gewähr, Stand Dezember 2026. Hetzner hat 2026 zweimal die Cloud-Preise erhöht, die Quellen nennen unterschiedliche Daten. Vor jeder Bestellung prüfe ich die offizielle Preisliste und hole eine Freigabe ein.

## Bewertung der Hosting-Optionen

|                         | Option 1a: Premium + Supabase      | Option 1b: Premium + Hetzner-Server       | Option 2: Hostinger Business/Cloud                                 | Option 3: alles auf VPS    |
| ----------------------- | ---------------------------------- | ----------------------------------------- | ------------------------------------------------------------------ | -------------------------- |
| Website                 | statisch auf Premium               | statisch auf Premium                      | Business                                                           | VPS                        |
| Backend                 | Supabase Frankfurt                 | eigener Server (Docker)                   | Node.js bei Hostinger                                              | VPS                        |
| Datenbank               | Postgres mit RLS                   | Postgres mit RLS                          | MySQL/MariaDB, keine RLS                                           | Postgres                   |
| HttpOnly-Cookies im Web | nur mit Custom Domain (Pro + 10 $) | ja                                        | ja                                                                 | ja                         |
| Backups                 | ab Pro täglich                     | selbst (Snapshots + verschlüsselte Dumps) | Business täglich                                                   | selbst                     |
| Kosten im Betrieb       | ca. 35 $/Monat                     | ca. 10 bis 19 € netto                     | Verlängerung ca. 17 bis 26 $/Monat, plus Datenbank-Einschränkungen | wie 1b, plus Mail woanders |
| Betriebsaufwand         | gering                             | mittel (automatisiert)                    | gering, aber eingeschränkt                                         | mittel                     |
| Datenschutz             | US-Anbieter, EU-Region, SCC nötig  | deutscher Anbieter                        | Hostinger (Litauen)                                                | deutscher Anbieter         |

**Entscheidung:** Option 1b. Sie ist die günstigste Variante, die alle Sicherheitsanforderungen erfüllt, und hält die App-Daten bei einem deutschen Anbieter. Der Preis dafür ist eigener Serverbetrieb. Updates, Härtung und Backups laufen automatisiert, Runbooks beschreiben jeden Handgriff.

## Laufende Kosten

| Posten                                                                   | 100 Nutzer      | 1.000 Nutzer    | 10.000 Nutzer   |
| ------------------------------------------------------------------------ | --------------- | --------------- | --------------- |
| Hostinger Premium inkl. Domain und Mail                                  | bereits bezahlt | bereits bezahlt | bereits bezahlt |
| Hetzner Cloud inkl. IPv4 (CX23: 2 vCPU, 4 GB; ab 10k CX33: 4 vCPU, 8 GB) | ca. 6 €         | ca. 6 €         | ca. 9 €         |
| Hetzner-Backups (20 % des Serverpreises)                                 | ca. 1,20 €      | ca. 1,20 €      | ca. 1,80 €      |
| Hetzner Storage Box (verschlüsselte Offsite-Backups)                     | ca. 3,20 €      | ca. 3,20 €      | ca. 3,20 €      |
| Volume für Medien                                                        | 0 €             | ca. 1 €         | ca. 5 €         |
| **Summe netto**                                                          | **ca. 10 €**    | **ca. 11 €**    | **ca. 19 €**    |
| **Summe brutto**                                                         | **ca. 12 €**    | **ca. 13 €**    | **ca. 23 €**    |

Dazu ab Phase 6: Apple Developer Program 99 $ pro Jahr, Google Play 25 $ einmalig. Expo-Builds (EAS Free) und Expo Push bleiben bei dieser Größe kostenlos. Bis zum Livegang kostet der Betrieb 0 €: Alles läuft lokal in Docker, die CI ist für öffentliche Repositories frei.

Annahmen für 10.000 Nutzer: etwa 30 % aktiv, drei Workouts pro Woche mit je 20 Sätzen. Das ergibt rund 10 Millionen Satz-Zeilen pro Jahr, ungefähr 3 bis 5 GB Datenbank. Ein CX33 trägt das. Wächst die Last darüber, kommt ein zweiter Server nur für Postgres dazu (ca. 7 €).

Wenn der Hostinger-Tarif ausläuft und die Verlängerung teuer wird (laut Vergleichsseiten ca. 11 $/Monat), kann die statische Website auf den Hetzner-Server umziehen. Die E-Mail bräuchte dann einen anderen Anbieter.

## Dependency-Track

|                | Lokal auf dem Mac                                          | Eigener Server            |
| -------------- | ---------------------------------------------------------- | ------------------------- |
| Ressourcen     | Docker mit 6 bis 8 GB RAM, 2 bis 4 Kerne, ca. 10 GB Platte | CX33 (4 vCPU, 8 GB)       |
| Kosten         | 0 €                                                        | ca. 11 € brutto pro Monat |
| Erreichbarkeit | nur `127.0.0.1`                                            | nur über Tailscale-VPN    |
| Überwachung    | wenn der Mac läuft                                         | rund um die Uhr           |

Die Dokumentation von Dependency-Track nennt als Minimum 2 Kerne und 2 GB für den API-Server, der gebündelte Docker-Container läuft komfortabel mit 8 GB. Der Mac (Apple M2, 16 GB) reicht.

**Empfehlung:** lokal starten. Die CI erzeugt bei jedem Build CycloneDX-SBOMs für Website, App, API und Docker-Images und legt sie als Artefakte ab. Das Skript `tools/dt-sync` holt sie per `gh run download` und lädt sie in den lokalen Dependency-Track. Ein launchd-Job startet es täglich, wenn der Mac an ist. Dependency-Track bekommt nie eine öffentliche Adresse und die CI braucht keinen Zugang zum Mac. Damit Lücken auch bei ausgeschaltetem Mac auffallen, prüft OSV-Scanner jede Nacht in der CI die Lockfiles und GitHub schickt Dependabot-Alerts.

## Mac-Ausstattung

Auf dem Mac sind 22 GB frei. Gebraucht werden etwa:

| Werkzeug                                                    | Platz        |
| ----------------------------------------------------------- | ------------ |
| Xcode inkl. iOS-Simulator                                   | 40 bis 50 GB |
| Android Studio, SDK, Emulator                               | 15 bis 20 GB |
| Docker-Images und Volumes (Postgres, Dependency-Track, ZAP) | 10 bis 15 GB |
| node_modules, Caches                                        | 5 GB         |

Stand nach dem Aufräumen am 02.12.2026: 59 GB frei. Docker läuft über Colima (Docker Desktop ist deinstalliert). Phase 4 startet nur mit iOS (Simulator und Xcode). Android Studio und Emulator kommen dazu, sobald ein Android-Testgerät da ist. Der Code bleibt trotzdem für beide Plattformen geschrieben, Expo baut Android ohne Änderungen. Xcode ist noch nicht installiert.
