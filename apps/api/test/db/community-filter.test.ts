/** Wortfilter und Meldungsmail an den Endpunkten (App-Store-Richtlinie 1.2). */
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { asUser } from '../../src/db/client.ts';
import { report as reportTable } from '../../src/db/schema/index.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { pgErrorCode } from '../../src/routes/validation.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

type Who = 'anna' | 'ben' | 'admin';
interface Body {
  id?: string;
  error?: string;
  fields?: { field: string; message: string }[];
}

const OPERATOR = 'info@goldsteinpt.de';
const TITLE = 'Arschloch-Tag';
const EXERCISE = 'F0tzen Curl';

describe.skipIf(!hasDatabase)('Community: Wortfilter und Meldungen', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  let log = '';
  const cookies: Record<Who, string> = { anna: '', ben: '', admin: '' };
  const ids: Record<Who, string> = { anna: '', ben: '', admin: '' };
  let workout = '';
  // Eine Konfiguration für beide Instanzen, sonst gelten die Sitzungen nicht.
  const config = testConfig();

  const call = (
    who: Who,
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    payload?: object,
  ): Promise<LightMyRequestResponse> =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });
  const body = async (response: Promise<LightMyRequestResponse>) => (await response).json() as Body;
  const operatorMails = () => mailer.sent.filter((mail) => mail.to === OPERATOR);
  const profile = (change: object) => ({
    username: 'anna_public',
    displayName: 'Anna',
    bio: '',
    privacy: 'public',
    ...change,
  });
  const report = (targetType: string, targetId: string, reason = 'Beleidigend') =>
    call('ben', 'POST', '/reports', { targetType, targetId, reason });

  beforeAll(async () => {
    t = await createTestDatabase();
    const item = transformExercise(bankdruecken, licenses);
    if (item === null) throw new Error('Fixture ungültig');
    await importMasterData(t.migrator.db, [
      { id: 4, name: 'Pectoralis major', is_front: true },
      { id: 5, name: 'Triceps brachii', is_front: false },
    ]);
    await importExercises(t.migrator.db, [item]);

    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({
      config,
      logger: { level: 'error', stream: { write: (line: string) => void (log += line) } },
      services: { db: t.api.db, auth, mailer, outbox: inlineOutbox },
    });
    await app.ready();
    for (const who of Object.keys(cookies) as Who[]) {
      const session = await signUpAndIn(app, mailer, `${who}@example.org`);
      cookies[who] = session.cookie;
      ids[who] = session.id;
    }
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [ids.admin]);
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [ids.admin]);
    await call('anna', 'PUT', '/profile', profile({}));
    await call('ben', 'PUT', '/profile', profile({ username: 'ben_public', displayName: 'Ben' }));

    const own = await body(
      call('anna', 'POST', '/exercises', {
        translations: { de: { name: EXERCISE } },
        exerciseType: 'weight_reps',
      }),
    );
    const startedAt = new Date(Date.now() - 3_600_000).toISOString();
    workout = (await body(call('anna', 'POST', '/workouts', { startedAt }))).id ?? '';
    const saved = await call('anna', 'PUT', `/workouts/${workout}`, {
      name: TITLE,
      startedAt,
      exercises: [
        { exerciseId: own.id, sets: [{ metrics: { weight_kg: 20, reps: 8 }, completed: true }] },
      ],
    });
    // Speichern lehnt nie ab, sonst bliebe der Offline-Sync hängen.
    expect(saved.statusCode).toBe(200);
    await call('anna', 'POST', `/workouts/${workout}/finish`, {});
    await call('ben', 'POST', `/profiles/${ids.anna}/follow`);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it.each([
    ['username', { username: 'du_arsch' }],
    ['displayName', { displayName: 'F o t z e' }],
    ['bio', { bio: 'Ihr seid alle Hurensöhne' }],
  ])('Profil: %s wird am Feld abgelehnt und nicht gespeichert', async (field, change) => {
    const response = await call('anna', 'PUT', '/profile', profile(change));
    expect(response.statusCode).toBe(400);
    const answer = response.json() as Body;
    expect(answer.error).toBe('Ungültige Eingabe');
    expect(answer.fields).toEqual([{ field, message: expect.stringMatching(/Bitte/) as string }]);
    expect((await call('anna', 'GET', '/profile')).json()).toMatchObject({
      username: 'anna_public',
      displayName: 'Anna',
      bio: '',
    });
  });

  it('Kommentar: Ablehnung mit Meldung, nichts gespeichert', async () => {
    const response = await call('ben', 'POST', `/workouts/${workout}/comments`, {
      body: 'du W1chser',
    });
    expect(response.statusCode).toBe(400);
    const answer = response.json() as Body;
    expect(answer.fields?.[0]?.field).toBe('body');
    // Die App zeigt beim Kommentar nur error.
    expect(answer.error).toBe(answer.fields?.[0]?.message);
    expect((await call('anna', 'GET', `/workouts/${workout}/comments`)).json()).toEqual([]);
  });

  it.each([
    ['Feed', () => '/feed'],
    ['Workouts einer Person', () => `/profiles/${ids.anna}/workouts`],
    ['Workout-Detail', () => `/community/workouts/${workout}`],
  ])('%s: Titel und Übungsnamen ersetzt', async (_name, url) => {
    const response = await call('ben', 'GET', url());
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain('Arschloch');
    expect(response.body).not.toContain('F0tzen');
    const item = [response.json() as object].flat()[0];
    expect(item).toMatchObject({
      name: '***',
      exerciseNames: ['***'],
      topRecord: { exerciseName: '***' },
    });
    if ('exercises' in (item ?? {})) expect(item).toMatchObject({ exercises: [{ name: '***' }] });
  });

  it('eigene Ansicht außerhalb der Community bleibt unverändert', async () => {
    const own = (await call('anna', 'GET', `/workouts/${workout}`)).json();
    expect(own).toMatchObject({ name: TITLE, exercises: [{ name: EXERCISE }] });
  });

  it('Autor erfährt beim Teilen, im Detail und im Feed, was gefiltert ist', async () => {
    const own = (await call('anna', 'GET', `/community/workouts/${workout}`)).json() as {
      exercises: { exerciseId: string }[];
    };
    const filtered = { title: true, exerciseIds: [own.exercises[0]?.exerciseId] };
    expect(own).toMatchObject({ filtered });
    const shared = await call('anna', 'PUT', `/workouts/${workout}/visibility`, {
      visibility: 'public',
    });
    expect(shared.json()).toEqual({ visibility: 'public', filtered });
    expect((await call('anna', 'GET', '/feed')).json()).toMatchObject([{ filtered }]);
    // Andere bekommen nur ***, ohne Kennzeichen.
    for (const url of ['/feed', `/community/workouts/${workout}`]) {
      expect((await call('ben', 'GET', url)).body).not.toContain('filtered');
    }
  });

  it('ohne Treffer kein Kennzeichen', async () => {
    const startedAt = new Date(Date.now() - 1000).toISOString();
    const clean = (await body(call('ben', 'POST', '/workouts', { startedAt }))).id ?? '';
    const shared = await call('ben', 'PUT', `/workouts/${clean}/visibility`, {
      visibility: 'public',
    });
    expect(shared.json()).toEqual({ visibility: 'public' });
  });

  it('Freitext: ungefiltert gespeichert, für Admins sichtbar, nicht in der Mail', async () => {
    const own = await body(call('anna', 'POST', `/workouts/${workout}/comments`, { body: 'Na?' }));
    const comment = await body(
      call('ben', 'POST', `/workouts/${workout}/comments`, { body: 'Hm' }),
    );
    expect(own.id).toBeDefined();
    const details = 'Er nennt mich Arschloch. <b>Gruß</b> Ben';
    const payload = {
      targetType: 'comment',
      targetId: comment.id,
      reason: 'Rechtswidriger Inhalt',
      details,
    };
    // Frische Instanz: Ihr Zeitfenster ist zu, die Mail geht sofort raus.
    const inbox = new MemoryMailer();
    const auth = createAuth({ config, db: t.auth.db, mailer, rateLimit: false });
    const fresh = await buildApp({
      config,
      logger: false,
      services: { db: t.api.db, auth, mailer: inbox, outbox: inlineOutbox },
    });
    const send = () =>
      fresh.inject({
        method: 'POST',
        url: '/reports',
        payload,
        headers: { ...ORIGIN, cookie: cookies.anna },
      });
    const first = await send();
    expect(first.statusCode).toBe(201);
    const receipt = first.json() as { id: string; receivedAt: string };
    expect(Date.parse(receipt.receivedAt)).not.toBeNaN();
    expect((await send()).json()).toEqual(receipt);
    expect(inbox.sent).toHaveLength(1);
    expect(inbox.sent[0]?.text).toContain('Grund: Rechtswidriger Inhalt');
    expect(inbox.sent[0]?.text).not.toMatch(/Arschloch|Gruß|Ben/);
    await fresh.close();
    const open = (await call('admin', 'GET', '/admin/reports')).json() as { id: string }[];
    expect(open.find((entry) => entry.id === receipt.id)).toMatchObject({
      reason: 'Rechtswidriger Inhalt',
      details,
    });
    const tooLong = await call('anna', 'POST', '/reports', {
      ...payload,
      details: 'a'.repeat(1001),
    });
    expect(tooLong.statusCode).toBe(400);
    expect((tooLong.json() as Body).fields?.[0]?.field).toBe('details');
  });

  it('zweite Meldung ergänzt die offene, der strengere Grund bleibt', async () => {
    const comment = await body(
      call('ben', 'POST', `/workouts/${workout}/comments`, { body: 'Nochmal' }),
    );
    // Eigene Instanz, damit die Hinweis-Mail die der anderen Tests nicht verschiebt.
    const auth = createAuth({ config, db: t.auth.db, mailer, rateLimit: false });
    const instance = async (inbox: MemoryMailer) =>
      buildApp({
        config,
        logger: false,
        services: { db: t.api.db, auth, mailer: inbox, outbox: inlineOutbox },
      });
    const own = await instance(new MemoryMailer());
    // Zweite Instanz mit offenem Zeitfenster: Ihre erste Mail geht sofort raus.
    const inbox = new MemoryMailer();
    const later = await instance(inbox);
    let target = own;
    const send = (reason: string, details?: string) =>
      target.inject({
        method: 'POST',
        url: '/reports',
        payload: {
          targetType: 'comment',
          targetId: comment.id,
          reason,
          ...(details === undefined ? {} : { details }),
        },
        headers: { ...ORIGIN, cookie: cookies.anna },
      });
    const listed = async () =>
      (
        (await call('admin', 'GET', '/admin/reports')).json() as {
          targetId: string;
          reason: string;
          details: string;
        }[]
      ).filter((entry) => entry.targetId === comment.id);

    const first = (await send('Spam oder Werbung')).json() as { id: string; receivedAt: string };
    target = later;
    const second = await send('Rechtswidriger Inhalt', 'Das ist eine Drohung.');
    expect(second.statusCode).toBe(201);
    expect(second.json()).toEqual({ ...first, supplemented: true });
    // Wiederholung und milderer Grund ohne Neues ändern den Grund nicht.
    expect((await send('Rechtswidriger Inhalt', 'Das ist eine Drohung.')).json()).toEqual(first);
    await send('Beleidigend', 'Und beleidigend.');
    // Eine Mail für die Hochstufung, keine für Wiederholung oder weitere Nachträge.
    expect(inbox.sent).toHaveLength(1);
    expect(inbox.sent[0]?.text).toContain('Grund: Rechtswidriger Inhalt');
    expect(inbox.sent[0]?.text).not.toContain('Drohung');
    const entries = await listed();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.reason).toBe('Rechtswidriger Inhalt');
    expect(entries[0]?.details).toMatch(
      /^Nachtrag .+, Grund: Rechtswidriger Inhalt \(vorher: Spam oder Werbung\): Das ist eine Drohung\.\n\nNachtrag .+, Grund: Beleidigend: Und beleidigend\.$/,
    );
    const tooLong = await send('Beleidigend', 'a'.repeat(1000));
    expect(tooLong.statusCode).toBe(400);
    expect((tooLong.json() as Body).fields?.[0]).toMatchObject({ field: 'details' });
    expect((tooLong.json() as Body).fields?.[0]?.message).toContain('höchstens');
    expect((await listed())[0]?.details).toBe(entries[0]?.details);
    expect((await send('Beleidigend', 'a\u0000b')).statusCode).toBe(400);
    await call('admin', 'POST', `/admin/reports/${first.id}/decision`, { decision: 'dismiss' });
    await own.close();
    await later.close();
  });

  it('genau eine Mail je Meldung, ohne gemeldeten Text und ohne meldende Person', async () => {
    const before = operatorMails().length;
    expect((await report('workout', workout)).statusCode).toBe(201);
    // Dieselbe offene Meldung noch einmal löst nichts aus.
    expect((await report('workout', workout)).statusCode).toBe(201);
    const mails = operatorMails().slice(before);
    expect(mails).toHaveLength(1);
    expect(mails[0]?.text).toContain('Art: Workout · Grund: Beleidigend');
    expect(mails[0]?.text).toContain('https://goldsteinpt.de/app/admin/meldungen');
    expect(mails[0]?.text).not.toMatch(/Arschloch|ben|Ben|anna/);
  });

  it('weitere Meldungen im selben Fenster lösen keine weitere Mail aus', async () => {
    const before = operatorMails().length;
    expect((await report('user', ids.anna)).statusCode).toBe(201);
    expect(operatorMails()).toHaveLength(before);
  });

  it('Admin sieht Original: Nutzername, Anzeigename, Profiltext und Titel', async () => {
    // Altbestand von vor dem Filter.
    await t.admin.query(`UPDATE profile SET bio = 'du Arschloch' WHERE user_id = $1`, [ids.anna]);
    const open = (await call('admin', 'GET', '/admin/reports')).json() as {
      targetType: string;
      preview: string;
    }[];
    expect(open.find((entry) => entry.targetType === 'user')?.preview).toBe(
      '@anna_public\nAnzeigename: Anna\nProfiltext: du Arschloch',
    );
    expect(open.find((entry) => entry.targetType === 'workout')?.preview).toBe(
      `${TITLE}\nÜbungen: ${EXERCISE}`,
    );
  });

  it('scheitert die Mail, bleibt die Meldung gespeichert', async () => {
    // Neue Instanz: Ihr Zeitfenster ist noch zu, die erste Meldung geht sofort raus.
    const failing = new MemoryMailer();
    vi.spyOn(failing, 'send').mockRejectedValue(
      Object.assign(new Error(`550 <${OPERATOR}>`), { code: 'EENVELOPE' }),
    );
    const auth = createAuth({ config, db: t.auth.db, mailer, rateLimit: false });
    const second = await buildApp({
      config,
      logger: { level: 'error', stream: { write: (line: string) => void (log += line) } },
      services: { db: t.api.db, auth, mailer: failing, outbox: inlineOutbox },
    });
    const response = await second.inject({
      method: 'POST',
      url: '/reports',
      payload: { targetType: 'user', targetId: ids.ben, reason: 'Sonstiges' },
      headers: { ...ORIGIN, cookie: cookies.anna },
    });
    expect(response.statusCode).toBe(201);
    const stored = await t.admin.query(`SELECT 1 FROM report WHERE id = $1`, [
      (response.json() as Body).id,
    ]);
    expect(stored.rowCount).toBe(1);
    expect(log).toContain('Mail zu neuer Meldung nicht zugestellt');
    expect(log).not.toContain('@goldsteinpt.de');
    await second.close();
  });

  it('Kommentar ohne Profil: erst die Profilpflicht, dann der Filter', async () => {
    const response = await call('admin', 'POST', `/workouts/${workout}/comments`, {
      body: 'Arschloch',
    });
    expect(response.statusCode).toBe(403);
  });

  it('wer selbst meldet und entscheidet, handelt von Amts wegen', async () => {
    await call('admin', 'PUT', '/profile', profile({ username: 'ada', displayName: 'Ada' }));
    const created = await body(
      call('admin', 'POST', '/reports', {
        targetType: 'user',
        targetId: ids.ben,
        reason: 'Sonstiges',
      }),
    );
    const decided = await call('admin', 'POST', `/admin/reports/${created.id ?? ''}/decision`, {
      decision: 'ban',
      reason: 'Test',
    });
    expect(decided.statusCode).toBe(204);
    const notice = mailer.lastTo('ben@example.org')?.text;
    expect(notice).toContain('von Amts wegen');
    expect(notice).toContain('Beanstandeter Inhalt (Profil): „@ben_public\nAnzeigename: Ben');
  });

  it('Datenbank: Wer meldet, ändert nur Grund und Begründung, Admins bearbeiten', async () => {
    const [own] = await asUser(t.api.db, ids.anna, (tx) =>
      tx
        .insert(reportTable)
        .values({ reporterId: ids.anna, targetType: 'user', targetId: ids.ben, reason: 'Spam' })
        .returning({ id: reportTable.id }),
    );
    const update = (who: Who, change: Partial<typeof reportTable.$inferInsert>) =>
      asUser(t.api.db, ids[who], (tx) =>
        tx
          .update(reportTable)
          .set(change)
          .where(eq(reportTable.id, own?.id ?? ''))
          .returning({ id: reportTable.id }),
      );
    await expect(update('anna', { details: 'Mehr dazu' })).resolves.toHaveLength(1);
    for (const change of [
      { handledBy: ids.admin },
      { handledAt: new Date() },
      { status: 'resolved' as const },
    ]) {
      const code = await update('anna', change).then(() => 'ok', pgErrorCode);
      expect(code).toBe('42501');
    }
    const handled = { status: 'dismissed' as const, handledBy: ids.admin, handledAt: new Date() };
    await expect(update('admin', handled)).resolves.toHaveLength(1);
  });
});
