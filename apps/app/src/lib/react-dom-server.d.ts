/** Nur für Tests der Bausteine; @types/react-dom ist nicht installiert. */
declare module 'react-dom/server' {
  export function renderToStaticMarkup(element: import('react').ReactElement): string;
}
