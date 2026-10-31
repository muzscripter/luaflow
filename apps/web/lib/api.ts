import { ErrorResponseSchema, type ErrorResponse } from '@luaflow/contracts';
import { browserApiOrigin } from './api-origin';
import { browserDeviceId } from './device';

/**
 * Where the browser reaches the API. Unset in production, requests stay on the site's own origin
 * and proxy.ts forwards /v1 to the API. A localhost build value is ignored in production so a
 * copied dev setting cannot point visitors at their own machine.
 */
const API_ORIGIN =
  browserApiOrigin(process.env.NODE_ENV ?? 'production', process.env.NEXT_PUBLIC_API_ORIGIN) ?? '';

/** Absolute URL of an API route, for full-page navigations (OAuth sign-in starts there). */
export function apiUrl(path: string): string {
  return `${API_ORIGIN}/v1${path}`;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorResponse['error'],
    /** From Retry-After on 429/503, when the server sent one. */
    readonly retryAfterSeconds?: number,
  ) {
    super(body.message);
  }
}

/**
 * Browser API client. Sends the session cookie and, for unsafe methods, the CSRF token the
 * API returned from login or /auth/me.
 */
export async function apiFetch<T>(
  path: string,
  init: { method?: string; body?: unknown; csrfToken?: string | undefined } = {},
): Promise<T> {
  const method = init.method ?? 'GET';
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/v1${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...deviceHeader(),
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(init.csrfToken && method !== 'GET' ? { 'x-csrf-token': init.csrfToken } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    throw networkError();
  }
  return readResponse<T>(response, path);
}

/** Raw file upload: audit files as octet-stream, studio icons as their image type. */
export async function apiUpload<T>(
  path: string,
  body: Blob,
  csrfToken: string,
  contentType = 'application/octet-stream',
  method: 'POST' | 'PUT' = 'POST',
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/v1${path}`, {
      method,
      credentials: 'include',
      headers: { ...deviceHeader(), 'content-type': contentType, 'x-csrf-token': csrfToken },
      body,
    });
  } catch {
    throw networkError();
  }
  return readResponse<T>(response, path);
}

function retryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

function deviceHeader(): Record<string, string> {
  const id = browserDeviceId();
  return id ? { 'x-device-id': id } : {};
}

function networkError() {
  return new ApiError(0, {
    code: 'internal',
    message: 'shipLua could not be reached. Check your connection and try again.',
  });
}

async function readResponse<T>(response: Response, path: string): Promise<T> {
  if (response.status === 204) {
    return undefined as T;
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ErrorResponseSchema.safeParse(json);
    if (
      parsed.success &&
      parsed.data.error.code === 'plan_limit_reached' &&
      typeof window !== 'undefined'
    ) {
      const orgId = /^\/orgs\/([^/]+)(?:\/|$)/.exec(path)?.[1];
      if (orgId)
        window.dispatchEvent(
          new CustomEvent('shiplua:plan-limit', {
            detail: { orgId, message: parsed.data.error.message },
          }),
        );
    }
    throw new ApiError(
      response.status,
      parsed.success
        ? parsed.data.error
        : { code: 'internal', message: 'Unexpected response from the server.' },
      retryAfter(response),
    );
  }
  return json as T;
}
