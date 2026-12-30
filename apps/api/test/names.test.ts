import { describe, expect, it } from 'vitest';
import { moderationMails } from '../src/community/notices.ts';
import { greeting } from '../src/mail.ts';

describe('Anrede in Mails', () => {
  it('übernimmt nur regelkonforme Namen', () => {
    expect(greeting(' Anna ')).toBe('Hallo Anna,');
    for (const name of ['', 'x'.repeat(61), 'Klick https://boese.example', 'a\nb', 'boese.de']) {
      expect(greeting(name)).toBe('Hallo,');
    }
  });

  it('gilt auch für die Mails der Moderation', () => {
    const contact = { name: 'Gratis auf boese.example', email: 'x@example.org' };
    const mails = moderationMails(
      {
        decision: 'ban',
        targetType: 'user',
        reason: 'Werbung',
        ownInitiative: false,
        reportedAt: new Date(),
        affected: contact,
        reporter: contact,
      },
      'info@goldsteinpt.de',
    );
    expect(mails).toHaveLength(2);
    for (const mail of mails) expect(mail.text.startsWith('Hallo,\n')).toBe(true);
  });
});
