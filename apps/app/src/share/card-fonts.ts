/**
 * Ein SVG, das als Bild gezeichnet wird, sieht die Schriften der Seite nicht.
 * Deshalb wandern die verwendeten Schnitte als Daten ins SVG. Die Dateien
 * kommen aus dem eigenen Web-Export, nichts wird von fremden Servern geladen.
 */
export interface FontFaceData {
  family: string;
  /** data:-Adresse der Schriftdatei. */
  data: string;
}

export function withFontFaces(svg: string, faces: readonly FontFaceData[]): string {
  if (faces.length === 0) return svg;
  const rules = faces
    .map(({ family, data }) => `@font-face{font-family:${family};src:url(${data})}`)
    .join('');
  return svg.replace(/^<svg[^>]*>/, (opening) => `${opening}<style>${rules}</style>`);
}

const dataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(new Error('Schrift konnte nicht gelesen werden'));
    };
    reader.readAsDataURL(blob);
  });

/** Adressen der in der Seite angemeldeten Schriften, nach Familienname. */
function loadedFontUrls(): Map<string, string> {
  const urls = new Map<string, string>();
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue('font-family').replace(/["']/g, '');
      const url = /url\(["']?([^"')]+)/.exec(rule.style.getPropertyValue('src'))?.[1];
      if (url !== undefined) urls.set(family, url);
    }
  }
  return urls;
}

/**
 * Bettet die im SVG genannten Schriften ein. Fehlt eine, zeichnet der Browser
 * an der Stelle seine Ersatzschrift, das Bild entsteht trotzdem.
 */
export async function embedFonts(svg: string): Promise<string> {
  const used = [...loadedFontUrls()].filter(([family]) => svg.includes(`font-family="${family}`));
  const faces = await Promise.all(
    used.map(async ([family, url]) => {
      try {
        const response = await fetch(url);
        if (!response.ok) return null;
        return { family, data: await dataUrl(await response.blob()) };
      } catch {
        return null;
      }
    }),
  );
  return withFontFaces(
    svg,
    faces.filter((face) => face !== null),
  );
}
