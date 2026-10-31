import { initErrorReporting } from '@luaflow/observability';

export async function startErrorReporting(): Promise<void> {
  await initErrorReporting({
    dsn: process.env.SENTRY_DSN?.trim() || undefined,
    service: 'web',
    environment: process.env.NODE_ENV ?? 'production',
    release: process.env.RENDER_GIT_COMMIT || undefined,
  });
}
