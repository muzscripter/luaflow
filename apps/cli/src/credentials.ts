import { chmodSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What `shiplua login` keeps: the personal token and which site and studio it belongs to. */
export interface StoredLogin {
  site: string;
  token: string;
  org: string;
  user: string;
}

export function credentialsPath(home: string): string {
  return join(home, 'credentials.json');
}

/**
 * The saved sign-in, or null. Refuses a file other users can read (on macOS and Linux), so a token
 * that leaked through loose permissions isn't used until the person signs in again.
 */
export function readLogin(home: string, site: string): StoredLogin | null {
  const path = credentialsPath(home);
  try {
    if (process.platform !== 'win32' && (statSync(path).mode & 0o077) !== 0) return null;
    const data = JSON.parse(readFileSync(path, 'utf8')) as Partial<StoredLogin>;
    if (
      data.site !== site ||
      typeof data.token !== 'string' ||
      !data.token.startsWith('shiplua_')
    ) {
      return null;
    }
    return {
      site: data.site,
      token: data.token,
      org: typeof data.org === 'string' ? data.org : '',
      user: typeof data.user === 'string' ? data.user : '',
    };
  } catch {
    return null;
  }
}

/** Only this user can read the folder and the file (0700 / 0600). */
export function saveLogin(home: string, login: StoredLogin): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const path = credentialsPath(home);
  writeFileSync(path, `${JSON.stringify(login, null, 2)}\n`, { mode: 0o600 });
  // writeFileSync keeps an existing file's mode; make sure it is private either way.
  if (process.platform !== 'win32') chmodSync(path, 0o600);
}

export function forgetLogin(home: string): void {
  rmSync(credentialsPath(home), { force: true });
}
