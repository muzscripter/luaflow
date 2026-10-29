/**
 * Error reporting to Sentry, for the API, the worker and the web server. Off unless SENTRY_DSN is
 * set: without it nothing is loaded and every call is a no-op. Only errors are sent (no tracing,
 * no profiling), and events are stripped of request bodies, headers, cookies, query strings and
 * user data before they leave the process, so secrets and personal data never reach Sentry.
 */

export interface ErrorReportingOptions {
  dsn: string | undefined;
  /** Which process this is, attached as a tag. */
  service: 'api' | 'web' | 'worker';
  environment: string;
  /** Deploy identifier (e.g. RENDER_GIT_COMMIT), when known. */
  release?: string | undefined;
}

/** A context value attached to an event: ids, queue names, route patterns. Never secrets. */
export type ErrorContext = Record<string, string | number | undefined>;

interface Reporter {
  capture(error: unknown, context?: ErrorContext): void;
  flush(timeoutMs: number): Promise<boolean>;
}

const NOOP: Reporter = { capture: () => undefined, flush: () => Promise.resolve(true) };
let reporter: Reporter = NOOP;

interface RequestPart {
  method?: unknown;
  url?: unknown;
}

/** Keeps the method and the path; drops everything a request can carry that may be private. */
export function scrubEvent<T extends object>(event: T): T {
  const scrubbed = { ...event } as Record<string, unknown>;
  delete scrubbed['user'];
  delete scrubbed['breadcrumbs'];
  const request = scrubbed['request'] as RequestPart | undefined;
  if (request) {
    const path = typeof request.url === 'string' ? request.url.split(/[?#]/)[0] : undefined;
    scrubbed['request'] = {
      ...(typeof request.method === 'string' ? { method: request.method } : {}),
      ...(path ? { url: path } : {}),
    };
  }
  return scrubbed as T;
}

/** Starts Sentry when a DSN is configured. Safe to call once per process; returns whether it is on. */
export async function initErrorReporting(options: ErrorReportingOptions): Promise<boolean> {
  if (!options.dsn) return false;
  const Sentry = await import('@sentry/node');
  Sentry.init({
    dsn: options.dsn,
    environment: options.environment,
    ...(options.release ? { release: options.release } : {}),
    // Collect nothing about people or requests; scrubEvent below is a second line of defence.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      genAI: { inputs: false, outputs: false },
    },
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    initialScope: { tags: { service: options.service } },
    beforeSend: (event) => scrubEvent(event),
  });
  reporter = {
    capture: (error, context) => {
      Sentry.captureException(error, context ? { extra: context } : undefined);
    },
    flush: (timeoutMs) => Sentry.flush(timeoutMs),
  };
  return true;
}

/** Sends one unexpected error. A no-op when reporting is off. Never throws. */
export function reportError(error: unknown, context?: ErrorContext): void {
  try {
    reporter.capture(error, context);
  } catch {
    // Reporting must never take the request or job down with it.
  }
}

/** Waits for queued events before the process exits. Resolves at once when reporting is off. */
export function flushErrorReporting(timeoutMs = 2_000): Promise<boolean> {
  return reporter.flush(timeoutMs).catch(() => false);
}
