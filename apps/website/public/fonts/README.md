# Schriften

Alle Dateien liefert die Website selbst aus. Lizenz: SIL Open Font License 1.1.

| Schrift    | Quelle                                                     | Lizenztext           |
| ---------- | ---------------------------------------------------------- | -------------------- |
| Inter 4.1  | https://github.com/rsms/inter/releases/tag/v4.1            | `OFL-Inter.txt`      |
| Montserrat | Google Fonts, aus dem Avada-Export der Live-Seite          | `OFL-Montserrat.txt` |
| Open Sans  | wie Montserrat, entfällt mit den letzten alten Seitenarten | keiner, siehe unten  |

`OFL-Montserrat.txt` stammt aus https://github.com/google/fonts (`ofl/montserrat/OFL.txt`).

Für Open Sans liegt kein Lizenztext bei, die Dateien werden in Phase 2 gelöscht.

## Inter

Download `Inter-4.1.zip`, SHA-256
`9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`.

Die Dateien sind aus `web/Inter-{Regular,Medium,SemiBold,Italic}.woff2` mit `pyftsubset`
(fonttools 4.69.1) auf die Zeichenbereiche latin und latin-ext verkleinert. Die Bereiche
stehen als `unicode-range` in `src/styles/fonts.css`, `tnum` bleibt erhalten.

| Datei                              | SHA-256                                                            |
| ---------------------------------- | ------------------------------------------------------------------ |
| `inter-400-italic-latin-ext.woff2` | `911c77444950dbe943a0950e69f88d0df0d64c13252d305fc1a6ff8e551ebe83` |
| `inter-400-italic-latin.woff2`     | `918441a68bd887e1bf47b2a4e38926f3eed9aad6347eeda6b496d351ad8b6b46` |
| `inter-400-latin-ext.woff2`        | `6a52de0f4b5cde301dc6e8fa0f807a9652a70e7618d51b296e70aea8d493624c` |
| `inter-400-latin.woff2`            | `a398b673e237a3ab245f92c12bc4febc21f5ff567e616a1ada91212c6a2d6508` |
| `inter-500-latin-ext.woff2`        | `b8597af9a1872e8ae660f543f5e115e90727955a46e4e5964ec6659e50221705` |
| `inter-500-latin.woff2`            | `89d18966f03f58643e54fc0cb944375f02775f02278863f191529a5ea5a7f614` |
| `inter-600-latin-ext.woff2`        | `5ab25cc2ca2646758055fea9f703e0d4dd772d212fbe71f68314ea8c0964447d` |
| `inter-600-latin.woff2`            | `54490c1fc855ec51c07d2c2a84d6e1c5cdaf1eb8573649485a66603b0926ebae` |
