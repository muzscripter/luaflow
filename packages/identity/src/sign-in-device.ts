import { createHash } from 'node:crypto';
import { isIPv4, isIPv6 } from 'node:net';

/** Browser and operating system families, coarse on purpose: version bumps are not new devices. */
export interface DeviceFamily {
  browser: string;
  os: string;
}

const BROWSERS: [RegExp, string][] = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\b(?:OPR|Opera)\//, 'Opera'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Chrome|CriOS|Chromium)\//, 'Chrome'],
  [/\bSafari\//, 'Safari'],
  [/\bRobloxStudio\b/i, 'Roblox Studio'],
];

const SYSTEMS: [RegExp, string][] = [
  [/\b(?:iPhone|iPad|iPod)\b/, 'iOS'],
  [/\bAndroid\b/, 'Android'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bWindows\b/, 'Windows'],
  [/\b(?:Macintosh|Mac OS X)\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
];

const pick = (table: [RegExp, string][], value: string) =>
  table.find(([pattern]) => pattern.test(value))?.[1] ?? 'Other';

export function deviceFamily(userAgent: string | null | undefined): DeviceFamily {
  const ua = (userAgent ?? '').slice(0, 512);
  return { browser: pick(BROWSERS, ua), os: pick(SYSTEMS, ua) };
}

/** "Chrome on Windows", for the alert email. Never the raw user agent. */
export function describeDevice(userAgent: string | null | undefined): string {
  const { browser, os } = deviceFamily(userAgent);
  if (browser === 'Other' && os === 'Other') return 'an unknown browser';
  if (browser === 'Other') return `a browser on ${os}`;
  return os === 'Other' ? browser : `${browser} on ${os}`;
}

/** Expands an IPv6 address into its eight hextets, or null when it is not one. */
function hextets(address: string): string[] | null {
  const [head = '', tail, extra] = address.split('::');
  if (extra !== undefined) return null;
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? missing !== 0 : missing < 1) return null;
  return [...left, ...Array<string>(missing).fill('0'), ...right].map((h) =>
    h.toLowerCase().replace(/^0+(?=.)/, ''),
  );
}

/**
 * The network a sign-in came from: the /24 for IPv4 and the /48 for IPv6 (a home or office line,
 * not one address), or "unknown". IPv4-mapped IPv6 addresses count as IPv4.
 */
export function networkOf(ipAddress: string | null | undefined): string {
  const ip = (ipAddress ?? '').trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  if (isIPv4(ip)) {
    return `${ip.split('.').slice(0, 3).join('.')}.0/24`;
  }
  const zoneless = ip.split('%')[0] ?? '';
  if (isIPv6(zoneless) && !zoneless.includes('.')) {
    const groups = hextets(zoneless);
    if (groups) return `${groups.slice(0, 3).join(':')}::/48`;
  }
  return 'unknown';
}

/**
 * SHA-256 of the user id, browser family, OS family and network. Salting with the user id means
 * the same place gives a different value for every account, and only this digest is stored.
 */
export function signInFingerprint(
  userId: string,
  request: { ipAddress?: string | null; userAgent?: string | null },
): Uint8Array<ArrayBuffer> {
  const { browser, os } = deviceFamily(request.userAgent);
  // A plain Uint8Array (not Buffer) so it can be stored directly in a Prisma `Bytes` column.
  return new Uint8Array(
    createHash('sha256')
      .update(['v1', userId, browser, os, networkOf(request.ipAddress)].join('\n'))
      .digest(),
  );
}
