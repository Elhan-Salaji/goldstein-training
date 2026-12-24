import { mediaCleanup } from './account/cleanup.ts';
import { buildApp } from './app.ts';
import { createAuth } from './auth/auth.ts';
import { loadConfig, requiresStartTls } from './config.ts';
import { createDatabase } from './db/client.ts';
import { createSmtpMailer } from './mail.ts';
import { startMaintenance } from './maintenance.ts';
import { FileStorage } from './media/storage.ts';

const config = loadConfig();
const api = createDatabase(config.DATABASE_URL);
const authDb = createDatabase(config.DATABASE_AUTH_URL, { max: 5 });
const mailer = createSmtpMailer(config.SMTP_URL, config.MAIL_FROM, {
  requireTLS: requiresStartTls(config),
});
const storage = new FileStorage(config.MEDIA_DIR);
const auth = createAuth({
  config,
  db: authDb.db,
  mailer,
  accountCleanup: mediaCleanup(api.db, storage),
});

const app = await buildApp({ config, services: { db: api.db, auth, mailer, storage } });

const stopMaintenance = startMaintenance(api.db, app.log);

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, 'Fahre herunter');
  stopMaintenance();
  await app.close();
  await Promise.all([api.pool.end(), authDb.pool.end()]);
  process.exit(0);
};
process.once('SIGTERM', (signal) => void shutdown(signal));
process.once('SIGINT', (signal) => void shutdown(signal));

await app.listen({ host: config.HOST, port: config.PORT });
