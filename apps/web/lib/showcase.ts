import 'server-only';
import { ShowcaseResponseSchema, type ShowcaseResponse } from '@luaflow/contracts';
import { serverApiOrigin } from './api-origin';

/**
 * The homepage showcase, read on the server. Returns null when the API cannot be reached or has
 * nothing to show, so the page simply leaves those sections out.
 */
export async function getShowcase(): Promise<ShowcaseResponse | null> {
  const origin = serverApiOrigin();
  if (!origin) return null;
  try {
    const response = await fetch(`${origin}/v1/public/showcase`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      return null;
    }
    const parsed = ShowcaseResponseSchema.safeParse(await response.json());
    if (!parsed.success || (parsed.data.games.length === 0 && parsed.data.studios.length === 0)) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}
