# 0013: Sichere Datei-Uploads

**Status:** Vorgeschlagen

## Kontext

Hochgeladen werden Übungsbilder und -videos (Admin), Bilder zu eigenen Übungen und Profilbilder (Nutzer), Blogbilder (Admin).

## Entscheidung

- Annahme nur über die API, Grenzen pro Art: Bilder 10 MB, Videos 100 MB (nur Admin).
- Typ per Magic Bytes prüfen, nicht per Dateiendung. Erlaubt: JPEG, PNG, WebP, HEIC, MP4. Kein SVG.
- Bilder mit sharp dekodieren und als WebP neu schreiben. EXIF, XMP und GPS fallen dabei weg. Größen für Vorschau und Detail erzeugen.
- Videos mit ffmpeg ohne Metadaten neu verpacken, Länge begrenzen.
- Ablage auf eigenem Volume außerhalb jedes Webroots, Dateiname ist die Medien-ID.
- Öffentliche Medien (globale Übungen, Blog) liefert Caddy mit `nosniff` und Cache aus. Private Medien liefert nur die API nach Rechteprüfung.
- Verarbeitung in einem eigenen Worker-Prozess mit Zeit- und Speicherlimit.

## Konsequenzen

- ffmpeg und libvips im Container, beide in Trivy und SBOM.
- Ein Virenscanner (ClamAV) braucht ca. 1 GB RAM und lohnt sich erst, wenn Nutzer Dateien mit anderen teilen.

## Verworfen

- **Direkter Upload in Object Storage per Signed URL:** spart Serverlast, aber die Neukodierung braucht trotzdem einen Server.

## Umsetzung (Phase 2)

Umgesetzt ist der Teil für die Übungsbilder aus wger (`src/media/`, `src/wger/images.ts`, `GET /media/:id/:variant`). Uploads durch Admins und Nutzer kommen mit den Profilbildern in Phase 3.

- Erlaubt sind JPEG, PNG, WebP, GIF und AVIF. **Abweichung:** HEIC fehlt, weil die vorkompilierten sharp-Pakete HEVC aus Lizenzgründen nicht dekodieren. GIF und AVIF sind dazugekommen, weil wger sie nutzt.
- Animierte GIFs werden zu animiertem WebP (höchstens 120 Einzelbilder), die Vorschau ist das erste Bild.
- Größen: `full` bis 1200 px, `thumb` bis 320 px, nie vergrößert. Grenze gegen Dekompressionsbomben: 50 Megapixel.
- Dateien liegen unter `MEDIA_DIR`, Name ist `<id>-<variante>.webp`. Den Pfad bildet der Code nur aus der UUID.
- Ausgeliefert wird im Moment über die API: nur `visibility = 'public'`, RLS ohne Nutzer, `Cache-Control: immutable`. Caddy kann das später direkt übernehmen.
- Noch offen: eigener Worker-Prozess mit Zeit- und Speicherlimit. Der Import läuft als einmaliges Skript, Uploads von außen gibt es noch nicht.
