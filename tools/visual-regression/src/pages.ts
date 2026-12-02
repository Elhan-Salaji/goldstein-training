/** Seiten, die der Neubau 1:1 abbilden muss (URL-Inventar aus docs/phase-0/live-analyse.md). */
export const pages = [
  { name: 'start', path: '/' },
  { name: 'uber-mich', path: '/uber-mich/' },
  { name: 'mein-angebot', path: '/mein-angebot/' },
  { name: 'blog', path: '/blog/' },
  {
    name: 'beitrag-neujahr',
    path: '/neujahr-goldener-start-reden-ist-silber-taten-sind-gold-aktion/',
  },
  { name: 'impressum', path: '/impressum/' },
  { name: 'datenschutzerklarung', path: '/datenschutzerklarung/' },
  { name: 'cookie-richtlinie', path: '/cookie-richtlinie/' },
  { name: 'kategorie-fitness', path: '/category/fitness/' },
  { name: '404', path: '/diese-seite-gibt-es-nicht/' },
] as const;

/** Desktop, Tablet (iPad Air hochkant), Handy (iPhone 15). */
export const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 834, height: 1194 },
  { name: 'handy', width: 390, height: 844 },
] as const;

export const LIVE_URL = 'https://goldsteinpt.de';
