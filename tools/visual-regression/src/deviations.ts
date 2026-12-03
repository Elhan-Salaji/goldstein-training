/**
 * Freigegebene Abweichungen (Abweichungsliste in docs/phase-0/live-analyse.md)
 * für den Bildvergleich. Was nur auf einer Seite existiert oder dort anders
 * hoch ist, wird vor dem Screenshot ausgeblendet, damit alles darunter auf gleicher
 * Höhe liegt. Bewegte Inhalte werden auf beiden Seiten gleich übermalt.
 */

/** Element per Selektor, optional nur wenn es den Text enthält. */
export interface Target {
  selector: string;
  text?: string;
}

export interface Rule {
  /** Nr. in der Abweichungsliste oder kurzer Grund. */
  reason: string;
  /** Nur für diese Bildschirmbreiten, sonst immer. */
  viewports?: readonly string[];
  live?: readonly Target[];
  neubau?: readonly Target[];
}

/** Gilt auf allen Seiten. */
export const removeEverywhere: readonly Rule[] = [
  {
    reason: 'Cookie-Banner (Nr. 1), wird vorher geschlossen',
    live: [{ selector: '#cmplz-cookiebanner-container' }, { selector: '#cmplz-manage-consent' }],
    neubau: [{ selector: '[data-consent-banner]' }],
  },
  { reason: 'GTranslate entfällt (Nr. 7)', live: [{ selector: '.gtranslate_wrapper' }] },
  { reason: 'Link Cookie-Einstellungen (Nr. 15)', neubau: [{ selector: '[data-consent-open]' }] },
];

/** Bewegte Inhalte: auf beiden Seiten übermalen. */
export const maskEverywhere: Rule = {
  reason: 'Bildkarussell läuft automatisch, Parallax-Hintergründe hängen von der Scrollposition ab',
  live: [
    { selector: '.fusion-image-carousel' },
    { selector: '.fusion-parallax-up, .fusion-parallax-down, .fusion-parallax-fixed' },
  ],
  neubau: [{ selector: '[data-carousel]' }, { selector: '.awb-container:has([data-parallax])' }],
};

/** Je Seite (Name aus pages.ts). */
export const removeByPage: Record<string, readonly Rule[]> = {
  'uber-mich': [
    {
      reason: 'Slider-Titel auf dem Handy lesbar (Nr. 11)',
      viewports: ['handy'],
      live: [{ selector: '#sliders-container' }],
      neubau: [{ selector: '.page-slider' }],
    },
  ],
  'mein-angebot': [
    {
      reason: 'Slider-Titel auf dem Handy lesbar (Nr. 11)',
      viewports: ['handy'],
      live: [{ selector: '#sliders-container' }],
      neubau: [{ selector: '.page-slider' }],
    },
    {
      reason: 'Einwilligung im Paket-Formular (Nr. 5)',
      neubau: [{ selector: '.field--consent:has(#paket-einwilligung)' }],
    },
  ],
  blog: [
    {
      reason: 'Slider-Titel auf dem Handy lesbar (Nr. 11)',
      viewports: ['handy'],
      live: [{ selector: '#sliders-container' }],
      neubau: [{ selector: '.page-slider' }],
    },
    {
      reason: 'Englischer Demo-Block entfällt (Nr. 3)',
      live: [{ selector: 'main .fusion-fullwidth', text: 'Achieve Your Fitness Goals' }],
    },
  ],
  'cookie-richtlinie': [
    {
      reason: 'Text neu geschrieben (Nr. 13)',
      live: [{ selector: '.cmplz-document' }],
      neubau: [{ selector: '.legal__inner > *' }],
    },
  ],
  '404': [
    {
      reason: 'Links statt Suchfeld (Nr. 12)',
      live: [{ selector: 'main .fusion-builder-row > .fusion-layout-column:nth-child(3)' }],
      neubau: [{ selector: '.not-found .awb-col:nth-child(3)' }],
    },
  ],
};
