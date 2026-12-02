# 0004: Backend mit Fastify, Drizzle und PostgreSQL auf Hetzner

**Status:** Vorgeschlagen

## Kontext

Vorgabe: günstigste Variante, die alle Sicherheitsanforderungen erfüllt, Hosting in der EU. Supabase erfüllt die Cookie-Anforderung erst mit Pro-Tarif und Custom Domain (ca. 35 $/Monat). Hostinger Business bietet nur MySQL ohne Row Level Security.

## Entscheidung

Eigener Server bei Hetzner (Deutschland) mit Docker Compose:

- **Caddy** als Reverse Proxy: automatisches TLS, Security-Header, Rate Limits
- **API** in TypeScript mit Fastify: `@fastify/rate-limit`, `@fastify/helmet`, `@fastify/multipart`, Zod-Typprovider, OpenAPI aus den Schemas
- **PostgreSQL** (aktuelle Hauptversion) mit Row Level Security
- **Drizzle ORM**: Schema in TypeScript, Migrationen als SQL-Dateien im Repo
- Medien auf einem eigenen Volume, Backups verschlüsselt auf eine Storage Box

**Was du lernen musst:** Drizzle beschreibt Tabellen als TypeScript-Objekte, Abfragen sehen aus wie SQL und sind voll typisiert. Migrationen erzeugt `drizzle-kit` als SQL, RLS-Policies schreiben wir dort von Hand.

## Konsequenzen

- Ca. 10 bis 19 € netto im Monat, keine Daten in den USA.
- Wir betreiben den Server selbst: automatische Sicherheitsupdates, Ansible-Härtung, Monitoring und Runbooks gehören zum Lieferumfang.
- Lokal und in der CI läuft derselbe Compose-Stack. ZAP scannt in der CI gegen diesen Stack.

## Verworfen

- **Supabase:** weniger Betrieb, aber teurer und US-Anbieter.
- **NestJS:** mehr Struktur ab Werk, aber schwerer und langsamer im Start. Fastify reicht mit Feature-Modulen.
- **Prisma:** eigene Query-Engine, RLS umständlicher.
