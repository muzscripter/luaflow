/** Storage key for the dashboard theme choice, shared with lib/theme.ts. */
export const THEME_KEY = 'lf:theme';

/** Runs inline in <head>. Kept tiny and dependency-free; mirrors resolve() below. */
export const THEME_SCRIPT = `try{if(/^\\/app(\\/|$)/.test(location.pathname)){var c=localStorage.getItem('${THEME_KEY}')||'dark',t=c==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):c;document.documentElement.dataset.theme=t==='light'?'light':'dark'}}catch(e){}`;
