import { SaveSegmentRequestSchema, type SaveSegmentRequest } from '@luaflow/contracts';

/*
 * A segment draft carried in the URL (/segments/new?draft=…), e.g. from a funnel drop-off.
 * base64url JSON; read back through the save schema, so a hand-edited link can only prefill
 * fields the builder would accept anyway. Nothing is saved until the person presses Create.
 */

export function encodeSegmentDraft(draft: SaveSegmentRequest): string {
  const bytes = new TextEncoder().encode(JSON.stringify(draft));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSegmentDraft(value: string | null): SaveSegmentRequest | null {
  if (!value || value.length > 8000) return null;
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const parsed = SaveSegmentRequestSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
