import { ErrorResponseSchema, type ErrorResponse } from '@luaflow/contracts';

const API_ORIGIN = process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorResponse['error'],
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
  init: { method?: string; body?: unknown; csrfToken?: string } = {},
): Promise<T> {
  const method = init.method ?? 'GET';
  const response = await fetch(`${API_ORIGIN}/v1${path}`, {
    method,
    credentials: 'include',
    headers: {
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(init.csrfToken && method !== 'GET' ? { 'x-csrf-token': init.csrfToken } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  if (response.status === 204) {
    return undefined as T;
  }
  const json: unknown = await response.json();
  if (!response.ok) {
    const parsed = ErrorResponseSchema.safeParse(json);
    throw new ApiError(
      response.status,
      parsed.success
        ? parsed.data.error
        : { code: 'internal', message: 'Unexpected response from the server.' },
    );
  }
  return json as T;
}
