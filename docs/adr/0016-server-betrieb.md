# 0016 Betrieb des API-Servers

**Status:** Vorgeschlagen (05.12.2026)

## Kontext

Die API (ADR 0004) braucht einen eigenen Server. Er soll wenig kosten, ohne laufende Handarbeit sicher bleiben und sich nach einem Totalausfall aus dem Repo und der Sicherung neu aufbauen lassen. Betreut wird er von einer Person.

## Entscheidung

- **Ein Hetzner-Cloud-Server** (CX23, x86, Debian 13) mit Docker Compose: Caddy für TLS, die API und PostgreSQL. Die Datenbank hängt in einem internen Docker-Netz ohne Internet. Nach außen offen sind 80 und 443, dazu SSH.
- **Grundeinrichtung per Skript** (`infra/server/grundeinrichtung.sh`, läuft einmal als root über SSH): SSH nur mit Schlüssel für zwei Benutzer (`elhan` mit sudo, `deploy` mit Docker), Firewall, Docker aus dem offiziellen Repository mit geprüftem Fingerabdruck, automatische Updates mit Neustart um 04:30.
- **Image ohne Registry:** Der Workflow „API deploy“ baut das Image, prüft es mit Trivy und schickt es per `docker save` über SSH auf den Server. Die letzten drei Images bleiben dort für ein Zurück.
- **Migrationen bei jedem Deploy** mit dem Image selbst (`werkzeug`-Dienst), danach Start mit Warten auf den Health-Check.
- **Sicherung mit restic** jede Nacht auf eine Hetzner Storage Box per SFTP: Datenbank-Dump, Rollen, Mediendateien und die Konfiguration mit den Geheimnissen. Verschlüsselt mit einem Passwort, das zusätzlich im Passwort-Manager liegt. Aufbewahrung 7 Tage, 4 Wochen, 3 Monate: Gelöschte Konten verschwinden so nach spätestens drei Monaten auch aus den Sicherungen. Einmal im Monat spielt ein Timer die letzte Sicherung in eine leere Datenbank zurück und zählt nach. Fehler melden sich per Mail.
- **Probelauf in der CI:** Bei jeder Änderung an API oder Server-Dateien startet der Workflow „API-Image“ den ganzen Stack mit Test-Zertifikat und prüft Health-Check, Registrierung und Mailversand.

## Konsequenzen

- Kosten laut Preisliste vom 05.12.2026: Server 5,99 €, Server-Backups bei Hetzner 1,10 €, Storage Box 3,20 €, zusammen 10,29 € netto (12,25 € brutto) im Monat.
- Single Point of Failure. Fällt der Server aus, ist die App offline, bis er neu aufgebaut ist (Runbook `docs/runbooks/server.md`). Verloren gehen höchstens die Daten seit der letzten Nacht.
- Ein Deploy unterbricht die API für wenige Sekunden, ein Neustart nach Updates für etwa eine Minute in der Nacht.
- Abweichung von Phase 0: Rate Limits setzt nur die API, nicht zusätzlich Caddy (das Standard-Image von Caddy hat kein Rate-Limit-Modul). SSH läuft ohne Tailscale, weil GitHub Actions den Server erreichen muss.

## Verworfen

- **GitHub Container Registry:** kostenlos, braucht aber ein Token auf dem Server oder ein öffentliches Paket. Der Weg über SSH reicht für einen Server.
- **Ansible:** mächtiger, aber für einen einzelnen Server mehr Einrichtung als ein paar Skripte.
- **Verwaltete Datenbank:** nimmt Sicherungen ab, kostet aber deutlich mehr als der ganze Server.
- **Nur Hetzner-Backups des Servers:** liegen beim selben Anbieter im selben Konto, sichern nur den ganzen Server und lassen sich nicht automatisch auf Lesbarkeit prüfen. Sie bleiben trotzdem an, als schneller Weg zurück nach einem missglückten Update.

## Nachtrag 09.12.2026

Bestellt ist ein netcup-VPS (2 vCPU x86, 4 GB RAM, 64 GB, Standort Nürnberg) statt des Hetzner-Servers. netcup bietet beim Installieren kein cloud-init an. Die Grundeinrichtung ist deshalb ein Skript, das bei beiden Anbietern gleich läuft (#174). Die Server-Backups von Hetzner entfallen damit, der Weg zurück nach einem Ausfall ist die nächtliche Sicherung mit restic.

## Nachtrag 24.12.2026

Der Server liefert auch die Website, Staging und die Web-App aus, siehe [ADR 0017](0017-website-auf-dem-server.md).
