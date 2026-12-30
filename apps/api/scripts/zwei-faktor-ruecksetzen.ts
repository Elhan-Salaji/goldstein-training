/**
 * Setzt die Zwei-Faktor-Anmeldung eines Kontos zurück (#309). Vorher den Ablauf
 * in docs/runbooks/zwei-faktor-ruecksetzen.md befolgen, vor allem die Prüfung
 * der Identität.
 *
 * Ohne --ausfuehren zeigt das Skript nur, was es tun würde:
 *
 *   node scripts/zwei-faktor-ruecksetzen.ts <email|konto-id>
 *   node scripts/zwei-faktor-ruecksetzen.ts <email|konto-id> --ausfuehren <konto-id> \
 *     --durch Elhan --geprueft-durch Furkan --pruefweg rueckruf|persoenlich
 *
 * Braucht DATABASE_ADMIN_URL und MIGRATOR_PASSWORD, zum Ausführen auch
 * SMTP_URL, MAIL_FROM und CONTACT_TO für die Mail an den Nutzer.
 */
import { parseArgs } from 'node:util';
import {
  findAccount,
  resetNotice,
  type ResetRecord,
  resetTwoFactor,
} from '../src/account/two-factor-reset.ts';
import { createDatabase } from '../src/db/client.ts';
import { createMailer, MailError } from '../src/mail.ts';

const USAGE = `Aufruf: zwei-faktor-ruecksetzen <email|konto-id>
  [--ausfuehren <konto-id> --durch <Name> --geprueft-durch <Name> --pruefweg rueckruf|persoenlich]
`;
// Nur Vornamen und Namen, damit keine Adresse ins Protokoll gerät.
const NAME = /^[\p{L} .-]{2,40}$/u;

const usage = (): never => {
  process.stderr.write(USAGE);
  process.exit(2);
};

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} fehlt`);
  return value;
};

const parse = () => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        ausfuehren: { type: 'string' },
        durch: { type: 'string' },
        'geprueft-durch': { type: 'string' },
        pruefweg: { type: 'string' },
      },
    });
  } catch {
    return usage();
  }
};

const { values, positionals } = parse();
const [reference] = positionals;
if (reference === undefined || positionals.length !== 1) usage();

const confirmed = values.ausfuehren;
let record: ResetRecord | undefined;
if (confirmed !== undefined) {
  const { durch: by, 'geprueft-durch': checkedBy, pruefweg: check } = values;
  if (
    by === undefined ||
    checkedBy === undefined ||
    !NAME.test(by) ||
    !NAME.test(checkedBy) ||
    (check !== 'rueckruf' && check !== 'persoenlich')
  ) {
    usage();
  } else {
    record = { by, checkedBy, check };
  }
}

// Vor jeder Änderung: Ohne Mailversand bliebe der Nutzer ohne Nachricht.
const notify =
  record === undefined
    ? undefined
    : {
        replyTo: required('CONTACT_TO'),
        mailer: createMailer({
          NODE_ENV: process.env['NODE_ENV'] ?? 'development',
          SMTP_URL: required('SMTP_URL'),
          MAIL_FROM: required('MAIL_FROM'),
        } as Parameters<typeof createMailer>[0]),
      };

const migratorUrl = new URL(required('DATABASE_ADMIN_URL'));
migratorUrl.username = 'migrator';
migratorUrl.password = required('MIGRATOR_PASSWORD');
const { db, pool } = createDatabase(migratorUrl.toString(), { max: 1 });

try {
  const state = await findAccount(db, reference ?? '');
  if (state === undefined) {
    process.stderr.write('Kein Konto zu dieser Angabe. Nichts geändert.\n');
    process.exitCode = 1;
  } else {
    process.stdout.write(
      [
        `Konto-ID:     ${state.id}`,
        `Rollen:       ${state.roles.join(', ') || 'keine'}`,
        `Zwei-Faktor:  ${state.twoFactor ? 'an' : 'aus'}`,
        `Sitzungen:    ${String(state.sessions)}`,
        'Wirkung:      Rollen entziehen, Sitzungen beenden, Geheimnis, Ersatzcodes und offene',
        '              Schritte löschen, Zwei-Faktor aus, Passwort ungültig, Mail an den Nutzer.',
        '',
      ].join('\n'),
    );
    if (state.lastAdmin) {
      process.stdout.write(
        'ACHTUNG: Das ist der letzte Admin. Die Rolle kommt nach neuer Zwei-Faktor-Einrichtung\n' +
          'nur über den Server zurück: node scripts/role.ts grant <email> admin\n',
      );
    }
    if (record === undefined || notify === undefined) {
      process.stdout.write(`Nichts geändert. Zum Ausführen: --ausfuehren ${state.id}\n`);
    } else if (confirmed?.toLowerCase() !== state.id) {
      process.stderr.write('Die Konto-ID bei --ausfuehren passt nicht. Nichts geändert.\n');
      process.exitCode = 2;
    } else {
      await resetTwoFactor(db, state.id, record);
      process.stdout.write('Zurückgesetzt.\n');
      try {
        await notify.mailer.send(resetNotice(state, notify.replyTo));
        process.stdout.write('Mail an den Nutzer verschickt.\n');
      } catch (error) {
        const code = error instanceof MailError ? String(error.code) : 'unbekannt';
        process.stderr.write(
          `Mail nicht verschickt (${code}). Den Nutzer von Hand informieren, nicht erneut ausführen.\n`,
        );
        process.exitCode = 1;
      }
    }
  }
} finally {
  await pool.end();
}
