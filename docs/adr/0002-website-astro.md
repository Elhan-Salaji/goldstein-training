# 0002: Website mit Astro als statischer Build

**Status:** Vorgeschlagen

## Kontext

Die Website muss pixelgenau wie die Avada-Seite aussehen, gut für SEO sein und auf Hostinger Premium laufen. Der Tarif liefert nur statische Dateien und PHP aus.

## Entscheidung

Astro mit `output: "static"`. Seiten und Layouts als `.astro`-Komponenten, CSS aus den Design-Tokens. Blogbeiträge holt Astro beim Build aus der API. Sitemap, RSS und Open Graph erzeugt Astro selbst. Redirects und Security-Header stehen in einer `.htaccess`, die LiteSpeed auswertet.

**Was du lernen musst:** Eine `.astro`-Datei hat oben einen Skriptteil (läuft nur beim Build) und darunter HTML mit Ausdrücken. Im Browser kommt reines HTML und CSS an. JavaScript gibt es nur dort, wo wir es ausdrücklich einbinden (Akkordeon, Formular, Cookie-Banner).

## Konsequenzen

- Kein Server und kein PHP auf Hostinger, damit keine Angriffsfläche dort.
- Neue Blogbeiträge erscheinen erst nach einem Build (ein bis drei Minuten, siehe 0010).
- CSP mit Hashes für die wenigen Inline-Skripte.

## Verworfen

- **Next.js Static Export:** liefert die React-Runtime auch auf reinen Infoseiten aus, Middleware und Bildoptimierung fehlen im Export.
- **WordPress behalten:** PHP-Updates, Plugin-Lücken und Login-Angriffe bleiben.
