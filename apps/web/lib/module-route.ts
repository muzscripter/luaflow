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
