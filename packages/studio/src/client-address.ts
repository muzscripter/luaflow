/**
 * Addresses that must not group "nearby" Studio sign-ins. Loopback, link-local, RFC1918 and
 * carrier-grade NAT ranges are shared by many people. The same ranges count when a proxy reports
 * them as IPv4-mapped IPv6 (`::ffff:10.1.2.3`), which the older prefix check missed for
 * 172.16/12, 169.254/16 and 100.64/10.
 */
export function isUnreliableClientAddress(ip: string): boolean {
  const value = stripIp(ip);
  if (!value) return true;
  const v4 = ipv4Of(value);
  if (v4) return isUnreliableV4(v4);
  if (value === '::' || value === '::1') return true;
  if (value.startsWith('fe80:')) return true;
  return /^f[cd][0-9a-f]{2}:/.test(value);
}

function stripIp(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  const unbracketed =
    trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
  const zone = unbracketed.indexOf('%');
  return zone === -1 ? unbracketed : unbracketed.slice(0, zone);
}

/** Dotted IPv4, or the IPv4 part of an IPv4-mapped IPv6 address. */
function ipv4Of(value: string): [number, number, number, number] | null {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  const dotted = mapped?.[1] ?? (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value) ? value : null);
  if (!dotted) return null;
  const parts = dotted.split('.').map((part) => Number(part));
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return null;
  }
  return parts as [number, number, number, number];
}

function isUnreliableV4(parts: [number, number, number, number]): boolean {
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  // 100.64.0.0/10 — many customers share one address.
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}
