# 0001: Monorepo mit pnpm und Turborepo

**Status:** Vorgeschlagen

## Kontext

Website, Web-App, iOS/Android-App und API teilen Typen, Validierung, API-Client, Design-Tokens, Texte und Geschäftslogik. Getrennte Repositories würden diese Teile kopieren oder über veröffentlichte Pakete versionieren.

## Entscheidung

Ein Repository mit pnpm Workspaces und Turborepo.

```
apps/website        Astro, statische Website
apps/app            Expo: iOS, Android, Web unter /app
apps/api            Fastify-API
packages/domain     Geschäftslogik (PR, 1RM, Meilensteine)
packages/contracts  Zod-Schemas, OpenAPI
packages/api-client typisierter Client
packages/design-tokens  Farben, Schriften, Abstände als CSS und TS
packages/i18n       Texte (Deutsch)
infra/              Docker Compose, Caddy, Ansible
tools/              wger-Import, Regressionstests, SBOM-Upload
docs/               ADRs, Runbooks
```

pnpm legt Abhängigkeiten strikt an (kein Zugriff auf nicht deklarierte Pakete) und hält ein einziges Lockfile. Turborepo baut und testet nur, was sich geändert hat, und cacht Ergebnisse.

## Konsequenzen

- Eine Änderung am API-Vertrag bricht sofort den Typcheck in App und Website.
- React Native braucht bei pnpm teilweise `node-linker=hoisted` für die App. Das prüft Phase 0.5.
- Eine SBOM pro App, nicht pro Repository.

## Verworfen

- **Nx:** mehr Funktionen (Generatoren, Abhängigkeitsgraph), dafür mehr Konfiguration, für vier Apps nicht nötig.
- **Getrennte Repos:** doppelte Pflege der geteilten Teile.
