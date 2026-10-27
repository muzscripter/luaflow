/**
 * localStorage that never throws: private windows, blocked storage and the server all read as
 * empty, so components render the same without it.
 */
export const safeStorage = {
  getItem(key: string): string | null {
    try {
      return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // Storage is a convenience; losing a preference is fine.
    }
  },
};

export function readJson(key: string): unknown {
  const raw = safeStorage.getItem(key);
  if (raw === null) {
    return undefined;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

export function writeJson(key: string, value: unknown): void {
  safeStorage.setItem(key, JSON.stringify(value));
}
