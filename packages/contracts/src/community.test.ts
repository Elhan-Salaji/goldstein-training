import { describe, expect, it } from 'vitest';
import {
  commentInputSchema,
  MAX_REPORT_DETAILS,
  profileInputSchema,
  profileSearchQuerySchema,
  reportDecisionSchema,
  REPORT_REASONS,
  reportInputSchema,
  visibilityResultSchema,
} from './community.ts';

const report = {
  targetType: 'comment',
  targetId: '01938a6e-0000-7000-8000-000000000001',
  reason: 'Rechtswidriger Inhalt',
};

describe('Meldung', () => {
  it('nennt rechtswidrige Inhalte als Grund', () => {
    expect(REPORT_REASONS).toContain('Rechtswidriger Inhalt');
  });

  it('Freitext ist freiwillig und begrenzt, Schimpfwörter sind erlaubt', () => {
    expect(reportInputSchema.parse(report).details).toBe('');
    const quoted = reportInputSchema.parse({ ...report, details: '  Er schrieb „Arschloch“ ' });
    expect(quoted.details).toBe('Er schrieb „Arschloch“');
    const long = { ...report, details: 'a'.repeat(MAX_REPORT_DETAILS + 1) };
    expect(reportInputSchema.safeParse(long).success).toBe(false);
  });
});

describe('Steuerzeichen in Freitext', () => {
  const profile = { username: 'anna', displayName: 'Anna', privacy: 'public' };
  const fields = (text: string) => [
    reportInputSchema.safeParse({ ...report, details: text }),
    reportInputSchema.safeParse({ ...report, reason: text }),
    reportDecisionSchema.safeParse({ decision: 'ban', reason: text }),
    commentInputSchema.safeParse({ body: text }),
    profileInputSchema.safeParse({ ...profile, bio: text }),
    profileSearchQuerySchema.safeParse({ q: text }),
  ];

  it('NUL und andere Steuerzeichen werden abgelehnt', () => {
    for (const code of [0, 1, 8, 27, 127, 133]) {
      const results = fields(`ab${String.fromCharCode(code)}cd`);
      expect(results.map((result) => result.success)).toEqual(results.map(() => false));
    }
  });

  it('Zeichen, die die Leserichtung umkehren, werden abgelehnt', () => {
    for (const code of [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) {
      const results = fields(`ab${String.fromCharCode(code)}cd`);
      expect(results.map((result) => result.success)).toEqual(results.map(() => false));
    }
  });

  it('Emoji-Folgen bleiben erlaubt', () => {
    // Familie (ZWJ), Flagge, Regionalflagge (Tags), Hautton
    for (const emoji of ['👨‍👩‍👧‍👦', '🇩🇪', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '💪🏽', '🏋🏿‍♀️']) {
      expect(fields(`Stark ${emoji}`).every((result) => result.success)).toBe(true);
    }
  });

  it('Zeilenumbruch und Tab bleiben erlaubt', () => {
    expect(fields('a\tb\r\nc').every((result) => result.success)).toBe(true);
  });
});

describe('Hinweis an den Autor', () => {
  it('ist ein zusätzliches, freiwilliges Feld', () => {
    expect(visibilityResultSchema.parse({ visibility: 'public' })).toEqual({
      visibility: 'public',
    });
    const filtered = { title: true, exerciseIds: [report.targetId] };
    expect(visibilityResultSchema.parse({ visibility: 'public', filtered }).filtered).toEqual(
      filtered,
    );
  });
});
