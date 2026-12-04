/**
 * Verbindungen aus Sicht des Trainers (GET /trainer-links liefert auch die
 * eigenen als Kunde). Offene Anfragen und aktive Kunden, nach Name sortiert.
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
