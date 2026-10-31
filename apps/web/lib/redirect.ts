/**
 * Only same-site app paths are allowed as post-login destinations.
 * The path must be `/app`, `/invite` or `/join` (or a page under the first two). Prefix matches
 * such as `/apple` and `/inviteevil` are rejected, as are backslash, control-character and
 * encoded-slash tricks that some browsers treat as a different host.
 */
export function safeNext(value: string | null | undefined, fallback = '/app'): string {
  if (!value || value.length > 512 || hasControlOrBackslash(value)) return fallback;
  if (/%(?:5c|2f|0d|0a|00)/i.test(value)) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  let url: URL;
  try {
    url = new URL(value, 'https://shiplua.local');
  } catch {
    return fallback;
  }
  if (url.origin !== 'https://shiplua.local' || url.username !== '' || url.password !== '') {
    return fallback;
  }
  const path = url.pathname;
  const allowed =
    path === '/app' ||
    path.startsWith('/app/') ||
    path === '/invite' ||
    path.startsWith('/invite/') ||
    path === '/join';
  return allowed ? value : fallback;
}

function hasControlOrBackslash(value: string): boolean {
  if (value.includes('\\')) return true;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}
