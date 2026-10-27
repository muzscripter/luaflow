import 'server-only';
import { PublicStatusResponseSchema, type PublicStatusResponse } from '@luaflow/contracts';

/** The public status page data, read on the server. Null when the API cannot be reached. */
export async function getPublicStatus(): Promise<PublicStatusResponse | null> {
  const internal = process.env.API_INTERNAL_URL;
  const origin = internal
    ? /^https?:\/\//.test(internal)
      ? internal
      : `http://${internal}`
    : (process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:4000');
  try {
    const response = await fetch(`${origin}/v1/public/status`, {
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      return null;
    }
    const parsed = PublicStatusResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
