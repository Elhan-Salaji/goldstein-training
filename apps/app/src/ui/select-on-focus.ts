/**
 * Beim Antippen den Inhalt eines Felds im Browser markieren. React Native Web
 * markiert bei `selectTextOnFocus` erst einen Takt später und ohne Prüfung: Wer
 * bis dahin schon getippt hat, überschreibt seine erste Ziffer mit der zweiten.
 */

/** Was vom DOM-Feld gebraucht wird, ohne die DOM-Typen einzubinden. */
export interface SelectableField {
  value: string;
  select: () => void;
  ownerDocument: { activeElement: unknown };
}

export function selectUnlessTyped(field: SelectableField): void {
  const before = field.value;
  // Erst einen Takt später, Safari verwirft eine sofortige Markierung.
  setTimeout(() => {
    if (field.ownerDocument.activeElement === field && field.value === before) field.select();
  }, 0);
}
