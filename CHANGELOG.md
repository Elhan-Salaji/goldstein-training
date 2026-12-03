# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [Semantic Versioning](https://semver.org/lang/de/).

## [Unveröffentlicht]

### Hinzugefügt

- Analyse der Live-Seite, Kostenschätzung, Datenmodell-Entwurf, Bedrohungsmodell und Datenschutz-Hinweise (Phase 0)
- Architekturentscheidungen 0001 bis 0015
- Monorepo mit pnpm 12, Turborepo, TypeScript 6 und ESLint 10
- Pre-Commit-Hooks: gitleaks, Prettier, ESLint, Commitlint
- CI: Formatierung, Lint, ShellCheck, Typecheck, Tests, Build
- Sicherheits-Pipeline: gitleaks, CodeQL, Semgrep, pnpm audit, Trivy, zizmor, CycloneDX-SBOM, nächtlicher OSV-Scan, ZAP-Baseline für Staging
- Dependency-Track v5 lokal mit täglichem SBOM-Import
- Dependabot für npm, GitHub Actions und Docker Compose
- SECURITY.md mit Meldeweg und ASVS-/MASVS-Stand
- Übungsbilder aus wger: neu kodiert als WebP ohne Metadaten, Lizenz und Autor pro Bild
- Admin-Ansicht für Übungen (Expo-Web) mit Zwei-Faktor-Anmeldung, Skript für Rollen
- Übungs-API: Liste und Suche, eigene Übungen, Admin-Bearbeitung mit Audit-Log, OpenAPI unter `/openapi.json`

### Sicherheit

- `cross-spawn` auf 7.1.2 angehoben (GHSA-ghv9-86vm-4v8m)
