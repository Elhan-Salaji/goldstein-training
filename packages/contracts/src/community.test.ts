import { describe, expect, it } from 'vitest';
import {
  MAX_REPORT_DETAILS,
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
