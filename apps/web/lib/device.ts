const STORAGE_KEY = 'shiplua.device';
const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * A random id kept in this browser's local storage and sent with API requests.
 * It is not a hardware id. Browsers cannot read a machine id. Clearing site data, a private
 * window, or another browser produces a different id. ShipLua uses it only to enforce a ban
 * on this browser profile.
 */
export function browserDeviceId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing && DEVICE_ID.test(existing)) return existing;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const id = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    return null;
  }
}
