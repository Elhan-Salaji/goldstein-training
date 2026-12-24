# Website goldsteinpt.de

Statischer Neubau der WordPress/Avada-Seite mit Astro. Ziel: gleiche Inhalte, gleiche URLs (siehe `docs/phase-0/live-analyse.md`). Die Optik folgt seit dem geschärften Design den Tokens `theme` und nicht mehr der alten Seite; die Umstellung läuft, noch nicht alle Seitenarten sind so weit.

## Befehle

| Befehl                                  | Zweck                                        |
| --------------------------------------- | -------------------------------------------- |
| `pnpm --filter @gt/website dev`         | Entwicklungsserver auf http://localhost:4321 |
| `pnpm --filter @gt/website build`       | statischer Build nach `dist/`                |
| `pnpm --filter @gt/website typecheck`   | `astro check`                                |
| `node apps/website/scripts/gen-grid.ts` | Spaltenklassen neu erzeugen                  |

## Aufbau

- `src/components/layout/` bildet Avadas Spaltenmodell nach: Zeile 104 % breit mit −2 % Rand, Spaltenbreiten je Breakpoint (ab 1100px, 801 bis 1099px, bis 800px), Innenabstand 1,92 % / Spaltenbreite. Breiten kommen als Klassen aus `src/styles/grid-columns.css`.
- Keine Inline-Styles und keine Inline-Skripte. Abschnitte setzen Abstände und Hintergründe in ihren eigenen Komponenten-Styles. So reicht in der CSP `'self'`.
- Umgestellte Teile nutzen nur `--gt-theme-*` und die Bausteine aus `src/styles/global.css` (`section`, `card`, `card-grid`) und `buttons.css`.
- In den noch nicht umgestellten Seiten stehen gemessene Werte mit Quelle im Kommentar.

## Fremde Inhalte

| Was                                       | Quelle                                          | Lizenz                                             |
| ----------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| Inter, Montserrat (`public/fonts/`)       | rsms/inter bzw. Google Fonts, siehe README dort | SIL Open Font License 1.1                          |
| Icons                                     | Font Awesome Free (npm)                         | Icons CC BY 4.0, Code MIT                          |
| Bilder unter `public/wp-content/uploads/` | WordPress-Medien der Live-Seite                 | Rechte bei Furkan bzw. Pexels/Pixabay, Liste folgt |
