import { base } from '@gt/config-eslint';

export default [
  ...base,
  {
    files: ['apps/app/src/**/*.tsx'],
    rules: {
      // react-native-web ruft `onPress` bei role="link" ohne href nicht per Tastatur auf.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name=/^(role|accessibilityRole)$/] Literal[value="link"]',
          message:
            'Kein role="link" von Hand: Ohne href geht es nicht per Tastatur (WCAG 2.1.1). ' +
            'ListRow/Button mit href, TextLink, LinkArea oder <Link asChild> verwenden.',
        },
      ],
    },
  },
];
