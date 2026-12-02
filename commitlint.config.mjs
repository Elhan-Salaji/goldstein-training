const forbidden = /co-authored-by|generated with|claude|anthropic|chatgpt|copilot/i;

export default {
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        // Commits gehören dem Team: keine Hinweise auf KI-Werkzeuge oder Co-Autoren-Zeilen.
        'no-tool-attribution': ({ raw }) => [
          !forbidden.test(raw ?? ''),
          'Keine Werkzeug- oder Co-Autoren-Hinweise in Commit-Nachrichten',
        ],
      },
    },
  ],
  rules: {
    // Deutsche Beschreibungen beginnen oft mit einem großgeschriebenen Substantiv.
    'subject-case': [0],
    'body-max-line-length': [2, 'always', 100],
    'no-tool-attribution': [2, 'always'],
  },
};
