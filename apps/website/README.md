# Website goldsteinpt.de

Statischer Neubau der WordPress/Avada-Seite mit Astro. Ziel: gleiche Inhalte, gleiche URLs (siehe `docs/phase-0/live-analyse.md`). Die Optik folgt seit dem geschärften Design den Tokens `theme` und nicht mehr der alten Seite.

## Befehle

| Befehl                                | Zweck                                        |
| ------------------------------------- | -------------------------------------------- |
| `pnpm --filter @gt/website dev`       | Entwicklungsserver auf http://localhost:4321 |
| `pnpm --filter @gt/website build`     | statischer Build nach `dist/`                |
| `pnpm --filter @gt/website typecheck` | `astro check`                                |

## Aufbau

- `src/components/layout/Container.astro` ist der Abschnitt mit Seitenrand und begrenzter Inhaltsbreite; Raster entstehen in den Komponenten mit CSS Grid.
- Keine Inline-Styles und keine Inline-Skripte. Abschnitte setzen Abstände und Hintergründe in ihren eigenen Komponenten-Styles. So reicht in der CSP `'self'`.
- Stile nutzen nur `--gt-theme-*` und die Bausteine aus `src/styles/global.css` (`section`, `card`, `card-grid`, `page-top`, `photo-text`) und `buttons.css`. Einzige feste Farbe ist das Markengrün des WhatsApp-Buttons.
- Text auf Fotos: leichte Abdunklung über dem Bild und ein weicher Kern hinter dem Text (`photo-text`).

## Fremde Inhalte

| Was                                       | Quelle                                          | Lizenz                                             |
| ----------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| Inter, Montserrat (`public/fonts/`)       | rsms/inter bzw. Google Fonts, siehe README dort | SIL Open Font License 1.1                          |
| Icons                                     | Font Awesome Free (npm)                         | Icons CC BY 4.0, Code MIT                          |
| Bilder unter `public/wp-content/uploads/` | WordPress-Medien der Live-Seite                 | Rechte bei Furkan bzw. Pexels/Pixabay, Liste folgt |
