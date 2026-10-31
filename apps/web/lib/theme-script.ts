/** Storage key for the dashboard theme choice, shared with lib/theme.ts. */
export const THEME_KEY = 'lf:theme';
/** The same choice as a cookie, so the dashboard's root layout sets data-theme on the server. */
export const THEME_COOKIE = 'lf-theme';

/** Cookie string for a theme choice: a year, whole site, never sent to other sites. */
export function themeCookie(choice: string): string {
  return `${THEME_COOKIE}=${choice}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/**
 * The theme the server can know: the saved choice, or for "system" the browser's
 * Sec-CH-Prefers-Color-Scheme hint. Undefined when only the browser can tell (the script decides).
 */
export function serverTheme(
  cookie: string | undefined,
  hint: string | null | undefined,
): 'light' | 'dark' | undefined {
  if (cookie === 'light' || cookie === 'classic') return 'light';
  if (cookie === 'dark') return cookie;
  if (cookie === 'system' && (hint === 'light' || hint === 'dark')) return hint;
  // No choice yet: the dashboard's default is dark.
  return cookie === undefined ? 'dark' : undefined;
}

/** Classic blue is the light theme plus a palette flag, <html data-palette>. */
export function serverPalette(cookie: string | undefined): 'classic' | undefined {
  return cookie === 'classic' ? 'classic' : undefined;
}

/**
 * Runs inline before the dashboard paints. Kept tiny and dependency-free; mirrors resolve() in
 * lib/theme.ts. It also copies a choice saved before the cookie existed into the cookie.
 */
export const THEME_SCRIPT = `try{if(/^\\/app(\\/|$)/.test(location.pathname)){var c=localStorage.getItem('${THEME_KEY}')||'dark',t=c==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):c,d=document.documentElement.dataset;d.theme=t==='light'||t==='classic'?'light':'dark';if(t==='classic')d.palette='classic';else delete d.palette;if(document.cookie.indexOf('${THEME_COOKIE}='+c)<0)document.cookie='${THEME_COOKIE}='+c+'; Path=/; Max-Age=31536000; SameSite=Lax'}}catch(e){}`;
