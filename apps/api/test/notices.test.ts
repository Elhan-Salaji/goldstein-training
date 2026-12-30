import { describe, expect, it } from 'vitest';
import { type DecisionFacts, moderationMails } from '../src/community/notices.ts';

const base: DecisionFacts = {
  decision: 'hide',
  reason: 'Beleidigung einer anderen Person',
  targetType: 'comment',
  reportedAt: new Date('2026-12-04T10:00:00Z'),
  ownInitiative: false,
  reporter: { name: 'Rita', email: 'rita@example.org' },
  affected: { name: 'Sam', email: 'sam@example.org' },
  commentBody: 'Du bist zu schwach',
};

describe('Mails nach einer Moderationsentscheidung', () => {
  it('Ausblenden: Begründung an die betroffene Person, Ergebnis an die meldende', () => {
    const [affected, reporter] = moderationMails(base, 'info@example.org');
    expect(affected).toMatchObject({
      to: 'sam@example.org',
      subject: 'Dein Kommentar wurde ausgeblendet',
      replyTo: 'info@example.org',
    });
    expect(affected?.text).toContain('Begründung: Beleidigung einer anderen Person');
    expect(affected?.text).toContain('„Du bist zu schwach“');
    expect(affected?.text).toContain('innerhalb von sechs Monaten');
    expect(affected?.text).not.toContain('Rita');

    expect(reporter).toMatchObject({
      to: 'rita@example.org',
      subject: 'Deine Meldung wurde geprüft',
    });
    expect(reporter?.text).toContain('am 04.12.2026 einen Kommentar gemeldet');
    expect(reporter?.text).toContain('ausgeblendet');
    expect(reporter?.text).not.toContain('Sam');
  });

  it('Sperre nennt die Folgen und den Weg zur Löschung', () => {
    const [affected] = moderationMails({ ...base, decision: 'ban', targetType: 'user' }, 'x@y.de');
    expect(affected?.subject).toBe('Dein Konto wurde gesperrt');
    expect(affected?.text).toContain('nicht mehr anmelden');
    expect(affected?.text).toContain('löschen');
  });

  it('nennt Anlass und Dauer der Maßnahme (Art. 17 DSA)', () => {
    const [hidden] = moderationMails(base, 'x@y.de');
    expect(hidden?.text).toContain('Anlass: eine Meldung vom 04.12.2026.');
    expect(hidden?.text).toContain('Dauer: unbefristet. Der Kommentar bleibt ausgeblendet');
    const [banned] = moderationMails({ ...base, decision: 'ban', ownInitiative: true }, 'x@y.de');
    expect(banned?.text).toContain('von Amts wegen');
    expect(banned?.text).toContain('Die Sperre gilt, bis wir sie aufheben.');
  });

  it('Sperre nennt Art und Text des beanstandeten Inhalts (Art. 17 DSA)', () => {
    const [banned] = moderationMails(
      { ...base, decision: 'ban', targetType: 'workout', content: 'Titel mit Beleidigung' },
      'x@y.de',
    );
    expect(banned?.text).toContain('Beanstandeter Inhalt (Workout): „Titel mit Beleidigung“');
    const [gone] = moderationMails({ ...base, decision: 'ban' }, 'x@y.de');
    expect(gone?.text).toContain('Beanstandeter Inhalt (Kommentar): nicht mehr abrufbar');
  });

  it('Sperre zitiert ungekürzt, erst weit über den Feldgrenzen begrenzt', () => {
    const content = `${'a'.repeat(5990)} Beleidigung`;
    const [banned] = moderationMails({ ...base, decision: 'ban', content }, 'x@y.de');
    expect(banned?.text).toContain(content);
    const [cut] = moderationMails(
      { ...base, decision: 'ban', content: '💪'.repeat(8000) },
      'x@y.de',
    );
    expect(cut?.text).toContain(`„${'💪'.repeat(7000)} …“`);
  });

  it('Abweisen schreibt nur der meldenden Person', () => {
    const mails = moderationMails({ ...base, decision: 'dismiss', reason: '' }, 'x@y.de');
    expect(mails.map((mail) => mail.to)).toEqual(['rita@example.org']);
    expect(mails[0]?.text).toContain(
      'weder einen Verstoß gegen die Nutzungsbedingungen noch gegen Gesetze',
    );
  });

  it('ohne bekannte Adresse keine Mail, lange Kommentare gekürzt', () => {
    expect(moderationMails({ ...base, reporter: null, affected: null }, 'x@y.de')).toEqual([]);
    const [affected] = moderationMails({ ...base, commentBody: 'a'.repeat(500) }, 'x@y.de');
    expect(affected?.text).toContain(`${'a'.repeat(300)} …`);
  });
});
