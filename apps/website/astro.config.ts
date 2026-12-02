import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://goldsteinpt.de',
  output: 'static',
  // WordPress-URLs enden auf "/" (z. B. /uber-mich/). Gleiche URLs, kein Redirect.
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // Stylesheets immer als Datei, nie inline: erlaubt eine strenge CSP ohne Hashes.
    inlineStylesheets: 'never',
  },
  // Astro 7 entfernt Leerzeichen zwischen Inline-Elementen standardmäßig (JSX-Regeln).
  // Für den 1:1-Nachbau gelten HTML-Regeln wie bei WordPress.
  compressHTML: true,
  // Scope-Kennung als Klasse: so greifen Komponenten-Styles auch auf die Wurzel
  // von Kind-Komponenten, denen die Klasse über das class-Prop übergeben wird.
  scopedStyleStrategy: 'class',
  // Keine Dev-Toolbar im Browser.
  devToolbar: { enabled: false },
  vite: {
    build: {
      // Nichts inline einbetten (Skripte, kleine Dateien als data:-URI).
      // So reicht in der CSP script-src 'self' ohne Hashes.
      assetsInlineLimit: 0,
    },
  },
});
