/** Feste Angaben der Website. Quelle: Live-Seite, freigegebene Korrekturen sind markiert. */

export const site = {
  name: 'Goldstein Personal Training',
  url: 'https://goldsteinpt.de',
  email: 'info@goldsteinpt.de',
  /** Wählbar für tel:-Links. */
  phoneHref: 'tel:+4915565896413',
  /** Anzeige im Header-Button wie live. */
  phoneDisplay: '015565896413',
  /**
   * Anzeige im Footer. Live fehlt dort eine Ziffer (+491556589641).
   * Freigegebene Korrektur, siehe Abweichungsliste Nr. 4.
   */
  phoneFooter: '+4915565896413',
  whatsappHref:
    'https://wa.me/+4915565896413?text=Hallo%2C%20ich%20m%C3%B6chte%20Ihren%20Personal%20Training-Service%20in%20Anspruch%20nehmen.',
  instagramHref: 'https://www.instagram.com/goldstein.pt/',
  logo: {
    src: '/wp-content/uploads/2025/12/gold-stein-pt-logo.png',
    width: 979,
    height: 216,
    alt: 'Goldstein Personal Training Logo',
  },
  icon: '/wp-content/uploads/2025/12/icon-gold-stein.png',
} as const;

export interface NavItem {
  label: string;
  href: string;
}

/** Hauptmenü in der Reihenfolge von WordPress. APP ist die freigegebene Ergänzung. */
export const mainNav: readonly NavItem[] = [
  { label: 'HOME', href: '/' },
  { label: 'ÜBER MICH', href: '/uber-mich/' },
  { label: 'ANGEBOT', href: '/mein-angebot/' },
  { label: 'BLOG', href: '/blog/' },
  { label: 'APP', href: '/app/' },
];
