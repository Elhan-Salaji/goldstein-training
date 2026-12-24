/** Lage eines Elements im Fenster, wie `measureInWindow` sie meldet. */
export interface Box<T> {
  item: T;
  y: number;
  width: number;
  height: number;
}

/**
 * Das oberste sichtbare Element. Elemente ohne Fläche gehören zu verdeckten
 * Ansichten und zählen nicht.
 */
export function topmost<T>(boxes: readonly Box<T>[]): T | undefined {
  let first: Box<T> | undefined;
  for (const box of boxes) {
    if (box.width === 0 && box.height === 0) continue;
    if (first === undefined || box.y < first.y) first = box;
  }
  return first?.item;
}
