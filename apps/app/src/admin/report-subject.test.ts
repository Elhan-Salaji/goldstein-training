import { describe, expect, it } from 'vitest';
import { reportSubject } from './report-subject.ts';

const person = { userId: 'u', username: 'sam', displayName: 'Sam Spam' };

describe('Name einer Meldung', () => {
  it('nennt Art, Nutzername und Grund', () => {
    expect(
      reportSubject({ targetType: 'user', targetUser: person, reason: 'Spam oder Werbung' }),
    ).toBe('Profil von @sam (Grund: Spam oder Werbung)');
  });

  it('kürzt einen langen Grund und kommt ohne Person aus', () => {
    const subject = reportSubject({
      targetType: 'comment',
      targetUser: null,
      reason: `Zeile eins\n${'x'.repeat(200)}`,
    });
    expect(subject).toBe(`Kommentar von unbekannt (Grund: Zeile eins ${'x'.repeat(49)}…)`);
  });
});
