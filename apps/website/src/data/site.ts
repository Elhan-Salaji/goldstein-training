/** Feste Angaben der Website. Quelle: Live-Seite, freigegebene Korrekturen sind markiert. */

export const site = {
  name: 'Goldstein Personal Training',
  url: 'https://goldsteinpt.de',
  email: 'info@goldsteinpt.de',
  // Telefon und WhatsApp: aktuelle Nummer auf Wunsch von Furkan (05.12.2026),
  // wie schon im Impressum. Live steht noch die alte 015565896413, siehe
  // Abweichungsliste Nr. 17.
  /** Wählbar für tel:-Links. */
  phoneHref: 'tel:+491767466069',
  /** Anzeige im Header-Button. */
  phoneDisplay: '0176 7466069',
  /** Anzeige im Footer, international geschrieben. */
  phoneFooter: '+49 176 7466069',
  whatsappHref:
    'https://wa.me/+491767466069?text=Hallo%20Furkan%2C%20ich%20interessiere%20mich%20f%C3%BCr%20dein%20Personal%20Training.',
  /** Sprungziel der Hauptaktion: das Erstgespräch-Formular auf der Startseite. */
  requestHref: '/#anfrage',
  requestLabel: 'Erstgespräch anfragen',
  instagramHref: 'https://www.instagram.com/goldstein.pt/',
  /** Anschrift wie im Impressum, auch für die strukturierten Daten (#121). */
  address: {
    street: 'Balthasar-Neumann-Str. 67',
    postalCode: '70437',
    city: 'Stuttgart',
    country: 'DE',
  },
  /** Für strukturierte Daten in internationaler Schreibweise. */
  phoneE164: '+491767466069',
  logo: {
    /** Neuer Pfad bei jeder Änderung am Bild: Bilder bleiben 30 Tage im Browser-Cache. */
    src: '/bilder/goldstein-personal-training-logo.png',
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

/**
 * Menüpunkt APP nur, wenn die Web-App mit ausgeliefert wird und der API-Server
 * läuft. Den Schalter setzt der Workflow „Website live“ (Eingabe „mit_app“)
 * über PUBLIC_APP_LIVE beim Bauen (#108, #111).
 */
export const APP_LIVE: boolean = import.meta.env['PUBLIC_APP_LIVE'] === 'true';

/** Hauptmenü in der Reihenfolge von WordPress. APP ist die freigegebene Ergänzung. */
export const mainNav: readonly NavItem[] = [
  { label: 'HOME', href: '/' },
  { label: 'ÜBER MICH', href: '/uber-mich/' },
  { label: 'ANGEBOT', href: '/mein-angebot/' },
  { label: 'BLOG', href: '/blog/' },
  ...(APP_LIVE ? [{ label: 'APP', href: '/app/' }] : []),
];
