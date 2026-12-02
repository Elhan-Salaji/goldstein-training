import js from '@eslint/js';
import astro from 'eslint-plugin-astro';
import tseslint from 'typescript-eslint';

/**
 * Basisregeln für alle Pakete. Pakete mit eigenem tsconfig ergänzen
 * typgestützte Regeln über `typeChecked(tsconfigRootDir)`.
 */
export const base = tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/.astro/**',
      'reports/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...astro.configs.recommended,
  {
    rules: {
      // Ausgaben laufen über den Logger, damit keine Gesundheitsdaten in Logs landen.
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
);

export function typeChecked(tsconfigRootDir) {
  return tseslint.config(...tseslint.configs.strictTypeChecked, {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir },
    },
  });
}
