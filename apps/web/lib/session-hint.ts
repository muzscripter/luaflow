/*
 * The session cookie is HttpOnly, so public pages can't see whether someone is signed in. The
 * app remembers it here after /auth/me answers (a flag only, never a token), so marketing and
 * sign-in pages skip the /auth/me call, and its 401, for people who are signed out.
 */
const KEY = 'lf:signed-in';

export function hasSessionHint(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    // Storage blocked: ask the API, as before.
    return true;
  }
}

export function setSessionHint(signedIn: boolean) {
  try {
    if (signedIn) window.localStorage.setItem(KEY, '1');
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: nothing to remember.
  }
}
