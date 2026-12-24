/** Vite liefert mit `?raw` den Dateiinhalt als Text, genutzt in Tests. */
declare module '*?raw' {
  const content: string;
  export default content;
}
