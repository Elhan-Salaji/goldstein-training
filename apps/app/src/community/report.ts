/** Texte rund um das Melden (Art. 16 DSA). Ohne React, damit sie sich testen lassen. */

export const detailsLabel = (reason: string): string =>
  reason === 'Rechtswidriger Inhalt'
    ? 'Was ist daran rechtswidrig? (freiwillig)'
    : 'Begründung (freiwillig)';

export const DETAILS_HINT =
  'Bitte keine persönlichen Daten anderer eintragen. Mit dem Absenden bestätigst du, dass deine Angaben nach deiner Überzeugung richtig und vollständig sind.';

export const SUPPLEMENTED = 'Du hattest das schon gemeldet. Wir haben deine Meldung ergänzt.';

const BERLIN = 'Europe/Berlin';

/** Eingangsbestätigung mit Datum und Uhrzeit in deutscher Zeit. */
export function receiptText(receivedAt: string): string {
  const at = new Date(receivedAt);
  const day = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: BERLIN }).format(at);
  const time = new Intl.DateTimeFormat('de-DE', { timeStyle: 'short', timeZone: BERLIN }).format(
    at,
  );
  return `Meldung eingegangen am ${day} um ${time} Uhr. Das Ergebnis bekommst du per E-Mail.`;
}
