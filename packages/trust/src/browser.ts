/**
 * A short, coarse browser summary for bug reports ("Chrome 142 on Windows"). Only the family,
 * major version and OS are kept, never the full user agent.
 */
export function summarizeBrowser(userAgent: string | null | undefined): string | null {
  if (!userAgent) {
    return null;
  }
  const ua = userAgent.slice(0, 512);
  const browser =
    match(ua, /Edg\/(\d+)/, 'Edge') ??
    match(ua, /OPR\/(\d+)/, 'Opera') ??
    match(ua, /Firefox\/(\d+)/, 'Firefox') ??
    match(ua, /Chrome\/(\d+)/, 'Chrome') ??
    match(ua, /Version\/(\d+)[\d.]* .*Safari\//, 'Safari') ??
    (/RobloxStudio/i.test(ua) ? 'Roblox Studio' : null);
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iOS'
      : /Mac OS X|Macintosh/.test(ua)
        ? 'macOS'
        : /Android/.test(ua)
          ? 'Android'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  if (!browser && !os) {
    return null;
  }
  return [browser ?? 'Unknown browser', os ? `on ${os}` : null].filter(Boolean).join(' ');
}

function match(ua: string, pattern: RegExp, name: string): string | null {
  const found = pattern.exec(ua);
  return found ? `${name} ${found[1]}` : null;
}
