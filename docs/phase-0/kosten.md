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

## Server für die API (Stand 05.12.2026)

Die günstigen Typen mit 4 GB sind bei Hetzner zeitweise ausverkauft. Dann zeigt die Bestellseite nur die deutlich teurere CPX-Reihe. Preise von Anbieter- und Vergleichsseiten, vor der Bestellung im Warenkorb prüfen.

| Server                       | Leistung             | Preis im Monat                                | Laufzeit                    | Einschätzung                                       |
| ---------------------------- | -------------------- | --------------------------------------------- | --------------------------- | -------------------------------------------------- |
| **Hetzner CX23**             | 2 vCPU (Intel), 4 GB | 5,49 € + 0,50 € IPv4 netto, **7,13 € brutto** | monatlich kündbar           | erste Wahl                                         |
| **Hetzner CAX11**            | 2 vCPU (ARM), 4 GB   | 5,99 € + 0,50 € IPv4 netto, ca. 7,72 € brutto | monatlich kündbar           | gleichwertig, Variable `API_RUNNER` setzen         |
| **netcup VPS 500 ARM G12.5** | 2 vCore (ARM), 4 GB  | ca. 7,03 € brutto                             | 24 Monate                   | Ausweiche, Standort Nürnberg (nicht Manassas, USA) |
| Hostinger KVM 1              | 1 vCPU, 4 GB         | ca. 5,49 €, danach ca. 11,99 €                | 24 Monate im Voraus bezahlt | über vier Jahre am teuersten                       |
| Hetzner CPX12                | 1 vCPU, 2 GB         | ca. 14 € brutto                               | monatlich kündbar           | zu teuer für die Leistung                          |
| Hetzner CPX22                | 2 vCPU, 4 GB         | ca. 23 € brutto                               | monatlich kündbar           | zu teuer für die Leistung                          |

Ein ARM-Server braucht keine Änderung am Code: Repository-Variable `API_RUNNER=ubuntu-24.04-arm` setzen, dann baut der Deploy-Workflow das Image für ARM. Die CI prüft das Image auf beiden Architekturen.

### Speicherbedarf (gemessen am 05.12.2026)

Gemessen mit dem Server-Stack aus `infra/server` (Caddy, API, PostgreSQL) auf einem lokalen Nachbau:

| Situation                                                   | Speicher der Container |
| ----------------------------------------------------------- | ---------------------- |
| Ruhezustand                                                 | ca. 190 MB             |
| 5.000 Anfragen, etwa 50 pro Sekunde                         | ca. 440 MB             |
| einmaliger Import der Übungsbilder (zusätzlich, kurzzeitig) | ca. 320 MB             |

Dazu kommen Betriebssystem und Docker mit etwa 250 bis 300 MB. 1 GB ist zu knapp: Treffen Sicherung, Deploy und Last zusammen, beendet Linux Datenbank oder API. Unter 2 GB nicht gehen, 4 GB sind die richtige Größe. Engpass ist der Speicher, nicht die Rechenleistung.

## Laufende Kosten

| Posten                                                | im Monat, netto                   | im Monat, brutto |
| ----------------------------------------------------- | --------------------------------- | ---------------- |
| Hostinger Premium mit Website, Domain und Mail        | bezahlt bis zum Vertragsende 2027 |                  |
| Server Hetzner CX23 inkl. IPv4                        | 5,99 €                            | 7,13 €           |
| Hetzner-Backups des Servers (20 %)                    | 1,10 €                            | 1,31 €           |
| Hetzner Storage Box BX11 (verschlüsselte Sicherungen) | 3,20 €                            | 3,81 €           |
| **Summe**                                             | **10,29 €**                       | **12,25 €**      |

Dazu: Apple Developer Program 99 USD pro Jahr, Google Play 25 USD einmalig. Expo (EAS, kostenloser Plan) reicht für einige Builds im Monat. Wächst die App über einige tausend aktive Nutzer, kommt ein größerer Server dazu (Preis dann prüfen).

Annahmen für 10.000 Nutzer: etwa 30 % aktiv, drei Workouts pro Woche mit je 20 Sätzen. Das ergibt rund 10 Millionen Satz-Zeilen pro Jahr, ungefähr 3 bis 5 GB Datenbank. Ein Server mit 4 vCPU und 8 GB trägt das.

### Nach dem Hostinger-Vertrag (2027)

Die Verlängerung von Hostinger Premium kostet laut Vergleichsseiten etwa 11 USD im Monat. Günstiger: Website, Mail und Domain zum Anbieter des App-Servers umziehen (Issue #119).

| Anbieter | Produkt                                         | Preis im Monat (brutto, vor Bestellung prüfen) |
| -------- | ----------------------------------------------- | ---------------------------------------------- |
| netcup   | Webhosting 1000: .de-Domain, bis 100 Postfächer | ca. 2,17 bis 2,69 €                            |
| Hetzner  | kleinstes Webhosting mit Postfächern und Domain | ca. 1,90 €                                     |

Die Website kann dort im Webhosting oder auf dem App-Server liegen. Das PHP-Skript für das Kontaktformular läuft in beiden Webhostings.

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

Stand nach dem Aufräumen am 02.12.2026: 59 GB frei. Docker läuft über Colima (Docker Desktop ist deinstalliert).

Stand 05.12.2026: Xcode ist installiert, aber ohne die Simulator-App. iOS-Simulatoren laufen nur ohne Fenster (simctl, Maestro). Für Android gibt es die Kommandozeilen-Werkzeuge mit Emulator (AVD `goldstein`). Release-Builds für iOS prüft TestFlight.
