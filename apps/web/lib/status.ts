import 'server-only';
import { PublicStatusResponseSchema, type PublicStatusResponse } from '@luaflow/contracts';
import { serverApiOrigin } from './api-origin';

/** The public status page data, read on the server. Null when the API cannot be reached. */
export async function getPublicStatus(): Promise<PublicStatusResponse | null> {
  const origin = serverApiOrigin();
  if (!origin) return null;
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
