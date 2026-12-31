import { mediaCleanup } from './account/cleanup.ts';
import { buildApp } from './app.ts';
import { createAuth } from './auth/auth.ts';
import { loadConfig } from './config.ts';
import { createAppDatabase } from './db/client.ts';
import { createMailer } from './mail.ts';
import { createOutbox } from './outbox.ts';
import { startMaintenance } from './maintenance.ts';
import { FileStorage } from './media/storage.ts';

const config = loadConfig();
const api = createAppDatabase(config.DATABASE_URL);
const authDb = createAppDatabase(config.DATABASE_AUTH_URL, { max: 5 });
const mailer = createMailer(config);
const storage = new FileStorage(config.MEDIA_DIR);
const outbox = createOutbox();
const auth = createAuth({
  config,
  db: authDb.db,
  mailer,
  outbox,
  accountCleanup: mediaCleanup(api.db, storage),
});

const app = await buildApp({
  config,
  services: {
    db: api.db,
    authDb: authDb.db,
    auth,
    mailer,
    outbox,
    storage,
  },
});

const stopMaintenance = startMaintenance(api.db, authDb.db, app.log);

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, 'Fahre herunter');
  stopMaintenance();
  await app.close();
  // Docker wartet 10 s, bevor es den Prozess beendet.
  await outbox.idle(8000);
  await Promise.all([api.pool.end(), authDb.pool.end()]);
  process.exit(0);
};
process.once('SIGTERM', (signal) => void shutdown(signal));
process.once('SIGINT', (signal) => void shutdown(signal));

await app.listen({ host: config.HOST, port: config.PORT });
