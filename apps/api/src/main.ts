import { loadConfig } from '@luaflow/config';
import { assertRestrictedDatabaseRole, createPrismaClient } from '@luaflow/db';
import { createLogger } from '@luaflow/observability';
import { DevOutboxMailer, SmtpMailer, UnconfiguredMailer, type Mailer } from '@luaflow/mailer';
import { createApp } from './app.factory.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger({ name: 'luaflow-api', level: config.logLevel });
  const db = createPrismaClient({ databaseUrl: config.databaseUrl });
  if (config.isProduction) {
    await assertRestrictedDatabaseRole(db);
  }
  let mailer: Mailer;
  if (config.mail.smtpUrl && config.mail.from) {
    mailer = new SmtpMailer(config.mail.smtpUrl, config.mail.from);
  } else if (config.isProduction) {
    logger.warn('SMTP_URL is not set: invitations and account emails cannot be sent');
    mailer = new UnconfiguredMailer();
  } else {
    mailer = new DevOutboxMailer(
      config.mail.devOutboxDir,
      (line) => logger.warn(line),
      config.nodeEnv,
    );
  }

  const app = await createApp({ config, db, logger, mailer });
  await app.listen({ host: config.api.host, port: config.api.port });
  logger.info({ port: config.api.port }, 'api listening');

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down');
    await app.close();
    await db.$disconnect();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  // Config errors list variable names only; never print the environment.
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
