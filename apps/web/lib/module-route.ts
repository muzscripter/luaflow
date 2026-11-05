import { moduleForGameSlug, moduleForStudioPath, type STUDIO_MODULES } from '@luaflow/contracts';

/**
 * The module a studio page belongs to, from its URL path (`/app/<studio>/…`), or undefined for
 * core pages. Uses the same lists as the menus, so a page is blocked exactly when its menu item
 * is hidden.
 */
export function moduleForAppPath(pathname: string): (typeof STUDIO_MODULES)[number] | undefined {
  const [app, , area, projectId, slug] = pathname.split('/').filter(Boolean);
  if (app !== 'app' || !area) return undefined;
  if (area === 'experiences') return projectId && slug ? moduleForGameSlug(slug) : undefined;
  return moduleForStudioPath(`/${area}`);
}

/** Where "back" goes from a closed module page: the game overview for game pages, else studio home. */
export function moduleBackPath(pathname: string): { path: string; label: string } {
  const [app, , area, projectId] = pathname.split('/').filter(Boolean);
  if (app === 'app' && area === 'experiences' && projectId) {
    return { path: `/experiences/${projectId}`, label: 'Back to game overview' };
  }
  return { path: '', label: 'Back to studio home' };
}
