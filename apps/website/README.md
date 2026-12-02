# Website goldsteinpt.de

Statischer Neubau der WordPress/Avada-Seite mit Astro. Ziel: gleiche Optik, gleiche Inhalte, gleiche URLs (siehe `docs/phase-0/live-analyse.md`).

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
- Jeder Wert, der von den Design-Tokens abweicht, steht mit Messquelle im Kommentar. Gemessen wird mit `tools/visual-regression`.

## Fremde Inhalte

| Was                                       | Quelle                                            | Lizenz                                             |
| ----------------------------------------- | ------------------------------------------------- | -------------------------------------------------- |
| Montserrat, Open Sans (`public/fonts/`)   | Google Fonts, aus dem Avada-Export der Live-Seite | SIL Open Font License 1.1                          |
| Icons                                     | Font Awesome Free (npm)                           | Icons CC BY 4.0, Code MIT                          |
| Bilder unter `public/wp-content/uploads/` | WordPress-Medien der Live-Seite                   | Rechte bei Furkan bzw. Pexels/Pixabay, Liste folgt |
