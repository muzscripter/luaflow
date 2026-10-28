import 'server-only';
import {
  PublicSecurityControlsSchema,
  type PublicSecurityControls,
} from '@luaflow/contracts';

/** Public /security badges from the API. Null when the API cannot be reached. */
export async function getPublicSecurityControls(): Promise<PublicSecurityControls | null> {
  const internal = process.env.API_INTERNAL_URL;
  const origin = internal
    ? /^https?:\/\//.test(internal)
      ? internal
      : `http://${internal}`
    : (process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:4000');
  try {
    const response = await fetch(`${origin}/v1/public/security`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      return null;
    }
    const parsed = PublicSecurityControlsSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
