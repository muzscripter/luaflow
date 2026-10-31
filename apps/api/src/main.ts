import { loadConfig } from '@luaflow/config';
import { assertRestrictedDatabaseRole, createPrismaClient } from '@luaflow/db';
import { createLogger, flushErrorReporting, initErrorReporting } from '@luaflow/observability';
import { DevOutboxMailer, SmtpMailer, UnconfiguredMailer, type Mailer } from '@luaflow/mailer';
import { BullMqTransport } from '@luaflow/jobs';
import { LocalDevKms, SecretKeyKms, type KmsPort } from '@luaflow/security';
import { createApp } from './app.factory.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger({ name: 'luaflow-api', level: config.logLevel });
  if (
    await initErrorReporting({
      dsn: config.sentry.dsn,
      service: 'api',
      environment: config.nodeEnv,
      release: config.sentry.release,
    })
  ) {
    logger.info('error reporting: Sentry');
  }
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

  let kms: KmsPort | null = null;
  if (config.kms.secretKeys.length > 0) {
    kms = new SecretKeyKms(config.kms.secretKeys);
    logger.info({ kmsKeyId: kms.keyId }, 'Key service: SHIPLUA_KMS_KEYS');
  } else if (config.kms.localDevKey) {
    kms = new LocalDevKms(config.kms.localDevKey, config.nodeEnv);
    logger.warn('Using the local development KMS key. Never use it for real customer data.');
  } else {
    // Features that need encryption (MFA, Roblox connections) report that they are off.
    logger.warn('No KMS configured: two-step sign-in and stored provider secrets are disabled');
  }

  // Without Redis (single-process development) background work runs inside the API.
  const jobs = config.redisUrl
    ? new BullMqTransport({ url: config.redisUrl, maxRetriesPerRequest: null })
    : null;
  if (!jobs) {
    logger.warn('REDIS_URL is not set: background jobs run inside the API process');
  }
  logger.info({ roblox: config.roblox.adapter }, 'roblox adapter');
  logger.info({ assistant: config.assistant.provider }, 'assistant provider');

  const app = await createApp({ config, db, logger, mailer, kms, jobs });
  await app.listen({ host: config.api.host, port: config.api.port });
  logger.info({ port: config.api.port }, 'api listening');

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down');
    await app.close();
    await jobs?.close();
    await db.$disconnect();
    await flushErrorReporting();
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
