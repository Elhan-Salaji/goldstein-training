/**
 * Design-Tokens von goldsteinpt.de.
 *
 * Quelle: Avada-Optionen-Export vom 02.12.2026 und das kompilierte Live-CSS
 * (siehe docs/phase-0/live-analyse.md). Werte nicht schätzen: Jede Änderung
 * hier muss sich auf die Live-Seite oder eine freigegebene Abweichung stützen.
 */

/** Die acht globalen Farben aus Avada (--awb-color1 bis --awb-color8). */
export const palette = {
  white: '#ffffff', // awb-color1
  mist: '#ebeaea', // awb-color2
  silver: '#999999', // awb-color3
  gold: '#f9a22b', // awb-color4
  steel: '#747474', // awb-color5
  graphite: '#25292b', // awb-color6
  carbon: '#1e2123', // awb-color7
  black: '#000000', // awb-color8
} as const;

/**
 * Semantische Farben. Website und App greifen nur hierauf zu, nie direkt auf
 * die Palette. Ein heller Modus wäre ein zweiter Satz dieser Namen.
 */
export const color = {
  brand: palette.gold,
  background: palette.carbon,
  surface: palette.graphite,
  heading: palette.white,
  text: palette.silver,
  textMuted: palette.steel,
  link: palette.white,
  linkHover: palette.gold,
  border: palette.graphite,
  /** Formularfelder: --awb-color6 mit 50 % Deckkraft. */
  inputBackground: 'rgba(37, 41, 43, 0.5)',
  /** Formulartext: --awb-color8 mit Helligkeit + 80 %. */
  inputText: '#cccccc',
  buttonText: palette.white,
} as const;

export const fontFamily = {
  heading: 'Montserrat, Arial, Helvetica, sans-serif',
  body: '"Open Sans", Arial, Helvetica, sans-serif',
  /**
   * Die globale Avada-Option für die Navigation ist leer (Arial). Das Header-Layout
   * setzt aber Open Sans, gemessen auf allen Seiten (docs/phase-1/messung-live.json).
   */
  nav: '"Open Sans", Arial, Helvetica, sans-serif',
} as const;

/** Selbst gehostete Schnitte. Andere Gewichte lädt die Live-Seite nicht. */
export const fontFaces = [
  { family: 'Montserrat', weights: [300, 400, 700] },
  { family: 'Open Sans', weights: [400, 700] },
] as const;

interface TypeStyle {
  fontFamily: string;
  fontSize: string;
  fontWeight: number;
  lineHeight: string;
  letterSpacing: string;
  textTransform: 'none' | 'uppercase';
}

/**
 * Basisgrößen für Desktop. Avada skaliert Überschriften auf kleineren
 * Bildschirmen (typography_sensitivity 0.9, typography_factor 1.5). Die
 * gemessenen Größen pro Breakpoint ergänzt der Website-Nachbau.
 */
export const typography = {
  h1: {
    fontFamily: fontFamily.heading,
    fontSize: '100px',
    fontWeight: 700,
    lineHeight: '1.2',
    letterSpacing: '0px',
    textTransform: 'none',
  },
  h2: {
    fontFamily: fontFamily.heading,
    fontSize: '36px',
    fontWeight: 700,
    lineHeight: '1.2',
    letterSpacing: '0px',
    textTransform: 'none',
  },
  h3: {
    fontFamily: fontFamily.heading,
    fontSize: '22px',
    fontWeight: 700,
    lineHeight: '1.2',
    letterSpacing: '0px',
    textTransform: 'none',
  },
  h4: {
    fontFamily: fontFamily.heading,
    fontSize: '15px',
    fontWeight: 700,
    lineHeight: '1.2',
    letterSpacing: '0px',
    textTransform: 'none',
  },
  h5: {
    fontFamily: fontFamily.heading,
    fontSize: '14px',
    fontWeight: 700,
    lineHeight: '1.2',
    letterSpacing: '0px',
    textTransform: 'none',
  },
  h6: {
    fontFamily: fontFamily.heading,
    fontSize: '13px',
    fontWeight: 700,
    lineHeight: '1.2',
    letterSpacing: '0px',
    textTransform: 'none',
  },
  subheading: {
    fontFamily: fontFamily.heading,
    fontSize: '20px',
    fontWeight: 300,
    lineHeight: '1.1',
    letterSpacing: '1px',
    textTransform: 'none',
  },
  label: {
    fontFamily: fontFamily.heading,
    fontSize: '18px',
    fontWeight: 400,
    lineHeight: '1.2',
    letterSpacing: '0.015em',
    textTransform: 'uppercase',
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: '15px',
    fontWeight: 400,
    lineHeight: '2',
    letterSpacing: '0px',
    textTransform: 'none',
  },
  /** Gemessen im Header aller Seiten, abweichend von der globalen Avada-Option (15px). */
  nav: {
    fontFamily: fontFamily.nav,
    fontSize: '16px',
    fontWeight: 400,
    lineHeight: '32px',
    letterSpacing: '0px',
    textTransform: 'none',
  },
} as const satisfies Record<string, TypeStyle>;

/**
 * Responsive Überschriften wie in Avada (fusion-responsive-typography).
 * Quelle: kompiliertes Avada-CSS und -JS aus dem Export, auf der Live-Seite
 * bei 390, 600, 800, 834, 1000, 1099 und 1100px nachgemessen.
 *
 * Unterhalb von 1100px schrumpft eine Überschrift der Größe F linear:
 *   F − sensitivity · (F − min) · (maxViewport − vw) / (maxViewport − minViewport)
 * min ist factor · baseFontSize (22,5px). Kleinere Überschriften skalieren nicht.
 * maxViewport ist 800 bis 800px Breite und 1099 darüber. Deshalb springt eine
 * Überschrift bei 800px zurück auf volle Größe. Das ist Avadas Verhalten und
 * gehört zum 1:1-Nachbau.
 */
export const responsiveType = {
  sensitivity: 0.9,
  factor: 1.5,
  baseFontSize: 15,
  minViewport: 360,
  /** Bereiche in aufsteigender Reihenfolge: bis `upTo` px gilt `maxViewport`. */
  ranges: [
    { upTo: 800, maxViewport: 800 },
    { upTo: 1099, maxViewport: 1099 },
  ],
} as const;

/** Berechnet die Größe einer Überschrift in px bei einer Bildschirmbreite in px. */
export function responsiveFontSize(fontSize: number, viewportWidth: number): number {
  const { sensitivity, factor, baseFontSize, minViewport, ranges } = responsiveType;
  const minFontSize = factor * baseFontSize;
  if (fontSize <= minFontSize) return fontSize;
  const range = ranges.find((r) => viewportWidth <= r.upTo);
  if (!range) return fontSize;
  return (
    fontSize -
    (sensitivity * (fontSize - minFontSize) * (range.maxViewport - viewportWidth)) /
      (range.maxViewport - minViewport)
  );
}

export const button = {
  background: color.brand,
  text: color.buttonText,
  paddingBlock: '17px',
  paddingInline: '40px',
  /** Auf der alten Seite eckig. Abgerundet auf Furkans Wunsch, wie in der App (#139, #153). */
  radius: '10px',
  borderWidth: '0px',
  typography: typography.label,
} as const;

export const input = {
  height: '45px',
  fontSize: '13px',
  borderWidth: '1px',
  borderColor: color.border,
  radius: '0px',
  background: color.inputBackground,
  text: color.inputText,
} as const;

export const layout = {
  /** Inhaltsbreite (site_width). */
  siteWidth: '1170px',
  /** Seitenrand bei Abschnitten über die volle Breite (hundredp_padding). */
  fullWidthPadding: '30px',
  headerPaddingBlock: '2.5%',
  headerPaddingInline: '5%',
  navHeight: '127px',
  navItemPadding: '42px',
  footerPaddingTop: '88px',
  footerPaddingBottom: '100px',
  copyrightPaddingTop: '23px',
  copyrightPaddingBottom: '21px',
  copyrightFontSize: '13px',
} as const;

/** Breakpoints in px (max-width, wie Avada sie verwendet). */
export const breakpoint = {
  /** Mobiles Layout (content_break_point). */
  content: 800,
  /** Spalten brechen um (grid_main_break_point). */
  grid: 1099,
  /** Mobiler Header (side_header_break_point). */
  header: 1100,
} as const;

export const radius = {
  none: '0px',
  socialIcon: '2px',
} as const;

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

/**
 * Freigegebenes neues Design mit dem Grundton #141618. Es steht neben den
 * Avada-Werten, bis App und Website umgestellt sind; die Regel aus dem Kopf
 * dieser Datei gilt hier nicht. Abstände, Radien, Rahmen und Größen in px.
 */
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

export const tokens = {
  palette,
  color,
  fontFamily,
  fontFaces,
  typography,
  responsiveType,
  button,
  input,
  layout,
  breakpoint,
  radius,
} as const;

export type Tokens = typeof tokens;
