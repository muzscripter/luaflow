import { loadConfig } from '@luaflow/config';
import { assertRestrictedDatabaseRole, createPrismaClient } from '@luaflow/db';
import { createLogger } from '@luaflow/observability';
import { DevLogInvitationNotifier, UnconfiguredInvitationNotifier } from '@luaflow/orgs';
import { createApp } from './app.factory.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger({ name: 'luaflow-api', level: config.logLevel });
  const db = createPrismaClient({ databaseUrl: config.databaseUrl });
  if (config.isProduction) {
    await assertRestrictedDatabaseRole(db);
  }
  const webOrigin = config.webOrigins[0] ?? 'http://localhost:3000';
  const invitationNotifier = config.isProduction
    ? new UnconfiguredInvitationNotifier()
    : new DevLogInvitationNotifier(
        `${webOrigin}/invitations/accept`,
        (line) => logger.warn(line),
        config.nodeEnv,
      );

  const app = await createApp({ config, db, logger, invitationNotifier });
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
