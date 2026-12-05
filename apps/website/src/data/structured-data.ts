/**
 * Strukturierte Daten nach schema.org für die Startseite (#121). Google zeigt
 * daraus Name, Kontakt und Leistungen in der lokalen Suche. Alle Angaben
 * stehen so auch sichtbar auf der Website und im Impressum.
 */
import { site } from './site.ts';

/** Leistungen wie in den Abschnitten der Startseite. */
const SERVICES = [
  'Personal Training',
  'Individuelles Coaching für deine Gesundheit',
  'Schmerzfrei durchs Leben',
  'Maximale Leistungssteigerung',
  'Mehr Flexibilität und Mobilität',
] as const;

export function localBusiness(): Record<string, unknown> {
  const absolute = (path: string) => new URL(path, site.url).toString();
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${site.url}/#unternehmen`,
    name: site.name,
    description:
      'Personal Training in Stuttgart: individuell, effektiv, schmerzfrei. Training zu Hause, im Büro, im Studio oder draußen.',
    url: `${site.url}/`,
    logo: absolute(site.logo.src),
    image: absolute(site.logo.src),
    telephone: site.phoneE164,
    email: site.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: site.address.street,
      postalCode: site.address.postalCode,
      addressLocality: site.address.city,
      addressCountry: site.address.country,
    },
    areaServed: { '@type': 'City', name: 'Stuttgart' },
    sameAs: [site.instagramHref],
    makesOffer: SERVICES.map((name) => ({
      '@type': 'Offer',
      itemOffered: { '@type': 'Service', name },
    })),
  };
}

/** JSON für einen <script type="application/ld+json">-Block, ohne Möglichkeit, ihn zu beenden. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
