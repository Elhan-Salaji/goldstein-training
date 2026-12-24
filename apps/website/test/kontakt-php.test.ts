/**
 * Übergangs-Skript für die Kontaktformulare (public/kontakt.php, #108).
 *
 * Startet den eingebauten PHP-Server: mit `php` aus dem PATH (CI), sonst per
 * Docker mit PHP 8.2 wie bei Hostinger. Statt Mails zu senden schreibt das
 * Skript sie im Test in eine Datei (mail_log).
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveKeySha } from '@gt/contracts';
import { type Challenge, createChallenge, solveChallenge } from 'altcha-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const SECRET = 'test-geheimnis-mit-mindestens-32-zeichen';
const PHP_IMAGE = 'php:8.2-cli-alpine';
const START_TIMEOUT_MS = 60_000;

interface Server {
  url: string;
  mails: () => { to: string; subject: string; headers: Record<string, string>; body: string }[];
  stop: () => void;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => {
        if (address !== null && typeof address === 'object') resolve(address.port);
        else reject(new Error('Kein freier Port'));
      });
    });
  });
}

const localPhp = spawnSync('php', ['-v']).status === 0;

/** Startet PHP mit eigener Konfiguration. `limits` überschreibt das Rate-Limit. */
async function startServer(
  options: { config?: boolean; limits?: Record<string, [number, number]> } = {},
): Promise<Server> {
  const inDocker = !localPhp;
  // Docker unter macOS (colima) sieht nur das Home-Verzeichnis.
  const root = inDocker ? join(homedir(), '.cache') : tmpdir();
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(join(root, 'gt-kontakt-'));
  const port = await freePort();
  const name = `gt-kontakt-test-${port}`;
  // Pfade so, wie das PHP sie sieht.
  const base = inDocker ? '/cfg' : dir;
  mkdirSync(join(dir, 'daten'));
  if (options.config !== false) {
    const config = {
      secret: SECRET,
      to: 'info@example.org',
      from: 'noreply@example.org',
      data_dir: `${base}/daten`,
      mail_log: `${base}/mails.jsonl`,
      limits: options.limits ?? { challenge: [100, 60], post: [100, 3600] },
    };
    writeFileSync(
      join(dir, 'config.php'),
      `<?php return json_decode(${JSON.stringify(JSON.stringify(config))}, true);\n`,
    );
  }
  const env = { GOLDSTEIN_KONTAKT_CONFIG: `${base}/config.php` };
  let child: ChildProcess;
  // Letzte Ausgaben von `docker run`, für die Meldung beim gescheiterten Start.
  let output = '';
  if (inDocker) {
    child = spawn(
      'docker',
      [
        'run',
        '--rm',
        '--init',
        '--name',
        name,
        '-p',
        `127.0.0.1:${port}:8000`,
        '-e',
        `GOLDSTEIN_KONTAKT_CONFIG=${env.GOLDSTEIN_KONTAKT_CONFIG}`,
        '-v',
        `${join(PUBLIC_DIR, 'kontakt.php')}:/web/kontakt.php:ro`,
        '-v',
        `${dir}:/cfg`,
        PHP_IMAGE,
        'php',
        '-S',
        '0.0.0.0:8000',
        '-t',
        '/web',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    for (const stream of [child.stdout, child.stderr]) {
      stream?.on('data', (chunk) => (output = (output + String(chunk)).slice(-4000)));
    }
  } else {
    child = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', PUBLIC_DIR], {
      env: { ...process.env, ...env },
      stdio: 'ignore',
    });
  }
  const stop = () => {
    child.kill();
    if (inDocker) spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
    rmSync(dir, { recursive: true, force: true });
  };
  const url = `http://127.0.0.1:${port}/kontakt.php`;
  const deadline = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(5_000) });
      break;
    } catch (error) {
      if (Date.now() >= deadline) {
        stop();
        const logs = inDocker ? `\nContainer ${name}:\n${output || '(keine Ausgabe)'}` : '';
        throw new Error(
          `PHP-Server unter ${url} nach ${START_TIMEOUT_MS / 1000} s nicht erreichbar${logs}`,
          { cause: error },
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const log = join(dir, 'mails.jsonl');
  return {
    url,
    mails: () =>
      existsSync(log)
        ? readFileSync(log, 'utf8')
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as never)
        : [],
    stop,
  };
}

async function challenge(server: Server): Promise<Challenge> {
  const response = await fetch(`${server.url}?aktion=challenge`);
  expect(response.status).toBe(200);
  return (await response.json()) as Challenge;
}

async function solved(server: Server, given?: Challenge) {
  const current = given ?? (await challenge(server));
  const solution = await solveChallenge({ challenge: current, deriveKey: deriveKeySha });
  if (solution === null) throw new Error('Rätsel nicht gelöst');
  return { challenge: current, solution };
}

const ANFRAGE = {
  form: 'erstgespraech',
  name: 'Erika Muster',
  telefon: '+49 711 123456',
  email: 'erika@example.org',
  website: '',
};

function post(server: Server, body: unknown, method = 'POST') {
  return fetch(server.url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function decode(base64: string): string {
  return Buffer.from(base64.replaceAll(/\s/g, ''), 'base64').toString('utf8');
}

describe('kontakt.php', { timeout: 60_000 }, () => {
  let server: Server;

  beforeAll(async () => {
    server = await startServer();
  }, 120_000);
  afterAll(() => server?.stop());

  it('stellt eine gültige Anfrage per Mail zu', async () => {
    const response = await post(server, { ...ANFRAGE, altcha: await solved(server) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });

    const mail = server.mails().at(-1);
    expect(mail?.to).toBe('info@example.org');
    expect(mail?.headers['Reply-To']).toBe('erika@example.org');
    expect(decode(mail?.subject.slice('=?UTF-8?B?'.length, -2) ?? '')).toBe(
      'Anfrage Erstgespräch: Erika Muster',
    );
    const text = decode(mail?.body ?? '');
    expect(text).toContain('Telefon: +49 711 123456');
    expect(text).not.toContain('Trainingsziel');
  });

  it('lehnt das gestrichene Trainingsziel mit der Meldung für ungültige Ziele ab', async () => {
    const before = server.mails().length;
    const response = await post(server, {
      ...ANFRAGE,
      form: 'paket',
      trainingsziel: 'Schmerzreduktion',
      altcha: await solved(server),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      fields: [{ field: 'trainingsziel', message: 'Bitte wähle ein Trainingsziel aus.' }],
    });
    expect(server.mails()).toHaveLength(before);
  });

  it('nimmt ein noch gesendetes Einwilligungsfeld an, ohne es zu mailen', async () => {
    const response = await post(server, {
      ...ANFRAGE,
      einwilligung: false,
      altcha: await solved(server),
    });
    expect(response.status).toBe(200);
    const text = decode(server.mails().at(-1)?.body ?? '');
    expect(text).not.toMatch(/einwillig|zugestimmt/i);
  });

  it('nimmt Rätsel aus altcha-lib mit demselben Geheimnis an', async () => {
    const fromLib = await createChallenge({
      algorithm: 'SHA-256',
      cost: 50,
      deriveKey: deriveKeySha,
      hmacSignatureSecret: SECRET,
      expiresAt: Math.floor(Date.now() / 1000) + 60,
    });
    const response = await post(server, {
      ...ANFRAGE,
      form: 'paket',
      trainingsziel: 'Muskelaufbau',
      altcha: await solved(server, fromLib),
    });
    expect(response.status).toBe(200);
    expect(decode(server.mails().at(-1)?.body ?? '')).toContain('Trainingsziel: Muskelaufbau');
  });

  it('lässt jede Lösung nur einmal zu', async () => {
    const altcha = await solved(server);
    expect((await post(server, { ...ANFRAGE, altcha })).status).toBe(200);
    expect((await post(server, { ...ANFRAGE, altcha })).status).toBe(400);
  });

  it('lehnt veränderte, abgelaufene und falsche Lösungen ab', async () => {
    const altcha = await solved(server);
    const before = server.mails().length;

    const cheaper = structuredClone(altcha);
    cheaper.challenge.parameters.cost = 1;
    expect((await post(server, { ...ANFRAGE, altcha: cheaper })).status).toBe(400);

    const wrong = structuredClone(altcha);
    wrong.solution.counter += 1;
    expect((await post(server, { ...ANFRAGE, altcha: wrong })).status).toBe(400);

    const expired = await createChallenge({
      algorithm: 'SHA-256',
      cost: 10,
      deriveKey: deriveKeySha,
      hmacSignatureSecret: SECRET,
      expiresAt: Math.floor(Date.now() / 1000) - 1,
    });
    expect((await post(server, { ...ANFRAGE, altcha: await solved(server, expired) })).status).toBe(
      400,
    );

    const otherSecret = await createChallenge({
      algorithm: 'SHA-256',
      cost: 10,
      deriveKey: deriveKeySha,
      hmacSignatureSecret: 'ein-anderes-geheimnis-mit-32-zeichen!!',
      expiresAt: Math.floor(Date.now() / 1000) + 60,
    });
    expect(
      (await post(server, { ...ANFRAGE, altcha: await solved(server, otherSecret) })).status,
    ).toBe(400);

    expect((await post(server, ANFRAGE)).status).toBe(400);
    expect(server.mails()).toHaveLength(before);
  });

  it('tut beim Honeypot so, als hätte es geklappt, sendet aber nichts', async () => {
    const before = server.mails().length;
    const response = await post(server, { ...ANFRAGE, website: 'https://spam.example' });
    expect(response.status).toBe(200);
    expect(server.mails()).toHaveLength(before);
  });

  it('prüft die Felder wie das Schema der Website', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ form: 'paket' }, 'trainingsziel'],
      [{ trainingsziel: 'Fliegen' }, 'trainingsziel'],
      [{ telefon: '12-34' }, 'telefon'],
      [{ telefon: 'ruf mich an' }, 'telefon'],
      [{ name: '   ' }, 'name'],
      [{ email: 'keine-mail' }, 'email'],
      [{ form: 'paket', trainingsziel: 'Schmerzreduktion' }, 'trainingsziel'],
      [{ form: 'newsletter' }, 'form'],
    ];
    for (const [change, field] of cases) {
      const response = await post(server, { ...ANFRAGE, ...change, altcha: await solved(server) });
      expect(response.status, field).toBe(400);
      const body = (await response.json()) as { fields: { field: string }[] };
      expect(body.fields.map((entry) => entry.field)).toContain(field);
    }
  });

  it('lässt keine Zeilenumbrüche in die Kopfzeilen', async () => {
    const response = await post(server, {
      ...ANFRAGE,
      name: 'Erika\r\nBcc: opfer@example.org',
      altcha: await solved(server),
    });
    expect(response.status).toBe(200);
    const mail = server.mails().at(-1);
    expect(JSON.stringify(mail?.headers)).not.toContain('Bcc');
    expect(mail?.subject).not.toMatch(/[\r\n]/);
  });

  it('lehnt andere Methoden, kaputtes JSON und zu große Anfragen ab', async () => {
    expect((await fetch(server.url)).status).toBe(405);
    expect((await post(server, ANFRAGE, 'PUT')).status).toBe(405);
    expect((await post(server, '{"form":')).status).toBe(400);
    expect((await post(server, '[1,2]')).status).toBe(400);
    expect((await post(server, { ...ANFRAGE, name: 'x'.repeat(9000) })).status).toBe(413);
  });
});

describe('kontakt.php ohne Konfiguration', { timeout: 60_000 }, () => {
  it('antwortet mit 503 und sendet nichts', async () => {
    const server = await startServer({ config: false });
    try {
      expect((await fetch(`${server.url}?aktion=challenge`)).status).toBe(503);
      expect((await post(server, ANFRAGE)).status).toBe(503);
    } finally {
      server.stop();
    }
  }, 120_000);
});

describe('kontakt.php Rate-Limit', { timeout: 60_000 }, () => {
  it('begrenzt Rätsel und Anfragen pro IP', async () => {
    const server = await startServer({ limits: { challenge: [2, 60], post: [2, 3600] } });
    try {
      expect((await fetch(`${server.url}?aktion=challenge`)).status).toBe(200);
      expect((await fetch(`${server.url}?aktion=challenge`)).status).toBe(200);
      expect((await fetch(`${server.url}?aktion=challenge`)).status).toBe(429);
      expect((await post(server, ANFRAGE)).status).toBe(400);
      expect((await post(server, ANFRAGE)).status).toBe(400);
      expect((await post(server, ANFRAGE)).status).toBe(429);
    } finally {
      server.stop();
    }
  }, 120_000);
});
