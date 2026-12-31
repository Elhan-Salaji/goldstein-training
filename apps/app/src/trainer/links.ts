/**
 * Verbindungen aus GET /trainer-links, die beide Seiten liefert: Trainer
 * sehen offene Anfragen und aktive Kunden, Kunden ihre laufende Verbindung.
 */
import type { TrainerLink } from '@gt/contracts';

export type ClientLink = TrainerLink & { partner: NonNullable<TrainerLink['partner']> };

const asTrainer = (links: readonly TrainerLink[]): ClientLink[] =>
  links.filter((link): link is ClientLink => link.role === 'trainer' && link.partner !== null);

const byName = (a: ClientLink, b: ClientLink) =>
  a.partner.name.localeCompare(b.partner.name, 'de') || a.id.localeCompare(b.id);

export function trainerView(links: readonly TrainerLink[]): {
  requests: ClientLink[];
  clients: ClientLink[];
} {
  const mine = asTrainer(links);
  return {
    // Älteste Anfrage zuerst, damit niemand ewig wartet.
    requests: mine
      .filter((link) => link.status === 'requested')
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)),
    clients: mine.filter((link) => link.status === 'active').sort(byName),
  };
}

/** Aktive Verbindung zu diesem Kunden oder undefined. */
export const activeClient = (
  links: readonly TrainerLink[],
  clientId: string,
): ClientLink | undefined =>
  asTrainer(links).find((link) => link.status === 'active' && link.partner.id === clientId);

/**
 * Laufende Verbindung des Kunden: offene Anfrage oder aktiv, die neueste.
 * Beendete und abgelehnte zählen nicht, dann kann er neu anfragen.
 */
export function currentTrainer(links: readonly TrainerLink[]): ClientLink | undefined {
  return links
    .filter(
      (link): link is ClientLink =>
        link.role === 'client' &&
        link.partner !== null &&
        (link.status === 'requested' || link.status === 'active'),
    )
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];
}

/** Name für die Karte auf dem Start: nur bei angenommener Freigabe, nicht bei offener Anfrage. */
export function acceptedTrainerName(links: TrainerLink[]): string | null {
  const link = currentTrainer(links);
  return link?.status === 'active' ? link.partner.name : null;
}
