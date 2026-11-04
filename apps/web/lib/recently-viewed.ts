/**
 * Recently opened app routes for ⌘K. Stored per studio on this browser only.
 * Labels are whatever the page trail said; paths are org-relative (`/tasks`, `/experiences/…`).
 */

const MAX = 8;

/** Old links that only redirect (Player spread lives in Explore). Never listed, even if stored. */
const REDIRECT_ONLY = [/^\/experiences\/[^/]+\/distributions$/];

function listable(path: string): boolean {
  return !REDIRECT_ONLY.some((pattern) => pattern.test(path));
}

export interface RecentEntry {
  path: string;
  label: string;
  at: number;
}

function key(orgId: string): string {
  return `shiplua:recent:${orgId}`;
}

function read(orgId: string): RecentEntry[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(key(orgId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentEntry =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as RecentEntry).path === 'string' &&
          typeof (item as RecentEntry).label === 'string' &&
          typeof (item as RecentEntry).at === 'number' &&
          listable((item as RecentEntry).path),
      )
      .slice(0, MAX);
  } catch {
    return [];
  }
}

function write(orgId: string, entries: RecentEntry[]): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key(orgId), JSON.stringify(entries.slice(0, MAX)));
    }
  } catch {
    // Prefs are a convenience.
  }
}

/** Record a visit. Skips the studio root Home spam and identical consecutive paths. */
export function pushRecent(orgId: string, path: string, label: string): RecentEntry[] {
  const clean = path.replace(/\/$/, '') || '';
  if (!clean || !listable(clean)) return read(orgId);
  const entries = read(orgId).filter((entry) => entry.path !== clean);
  entries.unshift({ path: clean, label: label.trim() || clean, at: Date.now() });
  write(orgId, entries);
  return entries.slice(0, MAX);
}

export function listRecent(orgId: string): RecentEntry[] {
  return read(orgId);
}
