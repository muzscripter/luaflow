/** Only same-site app paths are allowed as post-login destinations (no open redirects). */
export function safeNext(value: string | null | undefined, fallback = '/app'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return fallback;
  }
  return value.startsWith('/app') || value.startsWith('/invite') || value === '/join'
    ? value
    : fallback;
}
