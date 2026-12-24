type Box = Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left' | 'width' | 'height'>;

/** Überschneidet der Button eines der Elemente? Ausgeblendete (ohne Fläche) zählen nicht. */
export function overlapsAny(button: Box, others: readonly Box[]): boolean {
  if (button.width === 0 || button.height === 0) return false;
  return others.some(
    (other) =>
      other.width > 0 &&
      other.height > 0 &&
      other.left < button.right &&
      other.right > button.left &&
      other.top < button.bottom &&
      other.bottom > button.top,
  );
}
