// Server-side error reporting for the website (Sentry, only when SENTRY_DSN is set). The Node
// runtime loads it from a separate file so Edge bundles never pull in the SDK. The browser
// sends nothing to Sentry: no client SDK, no CSP change, no extra login JavaScript.

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startErrorReporting } = await import('./instrumentation-node');
    await startErrorReporting();
  }
}

type RequestErrorContext = { routePath?: string; routeType?: string };

export async function onRequestError(
  error: unknown,
  _request: { path: string; method: string },
  context: RequestErrorContext,
) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { reportError } = await import('@luaflow/observability');
  // The route pattern, not the requested path: ids and query strings stay out of the report.
  reportError(error, { route: context.routePath, routeType: context.routeType });
}
