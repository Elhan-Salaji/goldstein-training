/**
 * Design-Tokens für Website und App. `theme` ist die einzige Quelle für Farben,
 * Maße und Schriften. Abstände, Radien, Rahmen und Größen stehen in px.
 *
 * Abgeleitet wird an zwei Stellen: `toCss()` erzeugt daraus die Variablen
 * `--gt-theme-*` für die Website, die App importiert `theme` direkt.
 * `theme.test.ts` hält die Werte fest, prüft die Kontraste nach WCAG 2.2 und die
 * CSS-Ausgabe. Wer einen Wert ändert, ändert dort die Erwartung mit.
 */

interface ThemeSize {
  /** Zahl in px, Text wird unverändert übernommen. */
  size: number | string;
  /** Zahl in px, Text ist ein Faktor der Schriftgröße. */
  line: number | string;
}

interface ThemeTypeStyle {
  family: 'heading' | 'body';
  weight: number;
  uppercase: boolean;
  trackingEm: number;
  app?: ThemeSize;
  /** Website bis 800px. */
  web: ThemeSize;
  /** Website von 801 bis 1099px, nur wo sie von desktop abweicht. */
  tablet?: ThemeSize;
  /** Website ab 801px. */
  desktop: ThemeSize;
}

export const theme = {
  color: {
    background: '#141618',
    surface1: '#1e2123',
    surface2: '#2c3134',
    accentSurface: '#342e24',
    errorSurface: '#331f21',
    successSurface: '#1c2e26',
    borderSubtle: '#3a4145',
    divider: '#3a4145',
    dividerRaised: '#6b757b',
    /** Rahmen von Bedienelementen auf background und surface1. */
    borderControl: '#6b757b',
    /** Dasselbe auf surface2 und accentSurface, außerdem Rand von Überlagerungen. */
    borderControlRaised: '#808a90',
    textPrimary: '#ffffff',
    textSecondary: '#cccccc',
    textMuted: '#999999',
    accent: '#f9a22b',
    accentHover: '#ffb04a',
    accentPressed: '#e0901f',
    onAccent: '#141618',
    error: '#ff6b6b',
    success: '#5fd08a',
    warning: '#f2d45c',
    focus: '#ffffff',
    scrim: 'rgba(0,0,0,0.6)',
    /** Hinter Text auf Fotos. Ab 0.8 erreicht auch Gold auf Weiß 4,5:1. */
    photoScrim: 'rgba(20,22,24,0.8)',
    headerScrim: 'rgba(20,22,24,0.9)',
    imageBackdrop: '#ffffff',
  },
  space: { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64, 9: 96 },
  radius: { xs: 4, sm: 8, md: 10, lg: 14, pill: 999 },
  stroke: { thin: 1, strong: 2, accentBar: 3 },
  focusRing: { width: 2, offset: 2 },
  size: {
    targetMin: 24,
    target: 44,
    button: 52,
    buttonCompact: 44,
    field: 48,
    cell: 44,
    row: 56,
    chip: 36,
    checkbox: 20,
    tabBar: 64,
  },
  layout: {
    siteWidth: 1170,
    gutterMobile: 20,
    gutter: 30,
    formWidth: 560,
    appColumn: 480,
    appColumnForm: 640,
    appColumnWide: 1100,
  },
  font: {
    webHeading: 'Montserrat, Arial, Helvetica, sans-serif',
    webBody: 'Inter, Arial, Helvetica, sans-serif',
    app: {
      headingSemiBold: 'Montserrat_600SemiBold',
      headingBold: 'Montserrat_700Bold',
      body: 'Inter_400Regular',
      bodyMedium: 'Inter_500Medium',
      bodySemiBold: 'Inter_600SemiBold',
    },
  },
  fontFaces: [
    { family: 'Montserrat', weights: [600, 700] },
    { family: 'Inter', weights: [400, 500, 600] },
  ],
  type: {
    display: {
      family: 'heading',
      weight: 700,
      uppercase: true,
      trackingEm: 0,
      web: { size: 'clamp(30px, 9vw, 36px)', line: '1.15' },
      tablet: { size: 'clamp(36px, 5.5vw, 60px)', line: '1.1' },
      desktop: { size: 60, line: 66 },
    },
    h1: {
      family: 'heading',
      weight: 700,
      uppercase: true,
      trackingEm: 0,
      app: { size: 28, line: 34 },
      web: { size: 28, line: 34 },
      desktop: { size: 36, line: 44 },
    },
    h2: {
      family: 'heading',
      weight: 700,
      uppercase: false,
      trackingEm: 0,
      app: { size: 20, line: 26 },
      web: { size: 22, line: 28 },
      desktop: { size: 24, line: 30 },
    },
    h3: {
      family: 'heading',
      weight: 600,
      uppercase: false,
      trackingEm: 0,
      app: { size: 16, line: 22 },
      web: { size: 18, line: 24 },
      desktop: { size: 18, line: 24 },
    },
    body: {
      family: 'body',
      weight: 400,
      uppercase: false,
      trackingEm: 0,
      app: { size: 16, line: 24 },
      web: { size: 16, line: 26 },
      desktop: { size: 16, line: 26 },
    },
    bodySmall: {
      family: 'body',
      weight: 400,
      uppercase: false,
      trackingEm: 0,
      app: { size: 14, line: 20 },
      web: { size: 14, line: 22 },
      desktop: { size: 14, line: 22 },
    },
    caption: {
      family: 'body',
      weight: 500,
      uppercase: false,
      trackingEm: 0,
      app: { size: 12, line: 16 },
      web: { size: 13, line: 18 },
      desktop: { size: 13, line: 18 },
    },
    overline: {
      family: 'body',
      weight: 600,
      uppercase: true,
      trackingEm: 0.08,
      app: { size: 11, line: 16 },
      web: { size: 12, line: 16 },
      desktop: { size: 12, line: 16 },
    },
    button: {
      family: 'heading',
      weight: 700,
      uppercase: true,
      trackingEm: 0.02,
      app: { size: 15, line: 20 },
      web: { size: 16, line: 20 },
      desktop: { size: 16, line: 20 },
    },
    data: {
      family: 'body',
      weight: 500,
      uppercase: false,
      trackingEm: 0,
      app: { size: 16, line: 22 },
      web: { size: 16, line: 22 },
      desktop: { size: 16, line: 22 },
    },
    dataLarge: {
      family: 'body',
      weight: 600,
      uppercase: false,
      trackingEm: 0,
      app: { size: 24, line: 30 },
      web: { size: 28, line: 34 },
      desktop: { size: 28, line: 34 },
    },
  } satisfies Record<string, ThemeTypeStyle>,
} as const;

/**
 * Breakpoints der Website in px. Media Queries können keine Variablen lesen,
 * deshalb stehen die Zahlen dort ausgeschrieben.
 */
export const breakpoint = {
  /** Mobiles Layout (content_break_point). */
  content: 800,
  /** Spalten brechen um (grid_main_break_point). */
  grid: 1099,
  /** Mobiler Header (side_header_break_point). */
  header: 1100,
} as const;
