import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReportNotifier, REPORT_MAIL_LINES } from '../src/community/report-mail.ts';
import { MemoryMailer } from '../src/mail.ts';
import { inlineOutbox } from '../src/outbox.ts';

const HOUR = 60 * 60_000;
const notice = (reason = 'Beleidigend') => ({
  targetType: 'comment' as const,
  reason,
  createdAt: new Date('2026-12-04T10:00:00Z'),
});

describe('Mail zu neuen Meldungen', () => {
  const mailer = new MemoryMailer();
  const onError = vi.fn();
  const notifier = () =>
    createReportNotifier({
      mailer,
      outbox: inlineOutbox,
      to: 'info@example.org',
      moderationUrl: 'https://example.org/app/admin/meldungen',
      onError,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    mailer.sent.length = 0;
    onError.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('die erste Meldung geht sofort raus, mit Art, Grund, Zeit und Verweis', async () => {
    await notifier().notify(notice());
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({
      to: 'info@example.org',
      subject: 'Neue Meldung in der Community',
    });
    expect(mailer.sent[0]?.text).toContain(
      '- 04.12.2026, 11:00 · Art: Kommentar · Grund: Beleidigend',
    );
    expect(mailer.sent[0]?.text).toContain('https://example.org/app/admin/meldungen');
  });

  it('freier Text als Grund steht nicht in der Mail', async () => {
    await notifier().notify(notice('Er schrieb „du Opfer“, Gruß Rita, http://boese.example'));
    expect(mailer.sent[0]?.text).toContain('Grund: eigener Text, siehe Moderation');
    expect(mailer.sent[0]?.text).not.toMatch(/Opfer|Rita|boese/);
  });

  it('bündelt eine Flut: höchstens eine Mail je Stunde', async () => {
    const reports = notifier();
    for (let i = 0; i < 100; i += 1) await reports.notify(notice());
    expect(mailer.sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(mailer.sent).toHaveLength(2);
    expect(mailer.sent[1]?.subject).toBe('99 neue Meldungen');
    expect(mailer.sent[1]?.text.match(/^- 04/gm)).toHaveLength(REPORT_MAIL_LINES);
    expect(mailer.sent[1]?.text).toContain(`- und ${String(99 - REPORT_MAIL_LINES)} weitere`);
    // Danach ist Ruhe, bis wieder etwas kommt.
    await vi.advanceTimersByTimeAsync(5 * HOUR);
    expect(mailer.sent).toHaveLength(2);
    await reports.notify(notice());
    expect(mailer.sent).toHaveLength(3);
  });

  it('versucht es nach einem Fehler im nächsten Fenster erneut, ohne Adresse im Log', async () => {
    vi.spyOn(mailer, 'send').mockRejectedValueOnce(
      Object.assign(new Error('550 info@example.org'), { code: 'EENVELOPE' }),
    );
    await notifier().notify(notice());
    expect(mailer.sent).toHaveLength(0);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'EENVELOPE' }));
    expect(JSON.stringify(onError.mock.calls)).not.toContain('@');
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.subject).toBe('Neue Meldung in der Community');
  });

  it('behält den Hinweis, wenn die Warteschlange voll ist', async () => {
    let full = true;
    const reports = createReportNotifier({
      mailer,
      outbox: {
        run: async (job) => {
          if (full) return false;
          await job();
          return true;
        },
        idle: () => Promise.resolve(),
      },
      to: 'info@example.org',
      moderationUrl: 'https://example.org/app/admin/meldungen',
      onError,
    });
    await reports.notify(notice());
    expect(mailer.sent).toHaveLength(0);
    expect(onError).toHaveBeenCalledWith({ code: 'QUEUE_FULL' });
    full = false;
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(mailer.sent).toHaveLength(1);
  });

  it('verschickt Gesammeltes beim Herunterfahren', async () => {
    const reports = notifier();
    await reports.notify(notice());
    await reports.notify(notice());
    await reports.close();
    expect(mailer.sent).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    expect(mailer.sent).toHaveLength(2);
  });
});
