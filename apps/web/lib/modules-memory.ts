import { STUDIO_MODULE_IDS, type StudioModuleStateDto } from '@luaflow/contracts';

const key = (orgId: string) => `shiplua.modules.${orgId}`;

/**
 * The last module list this tab saw, so a reload shows module pages at once instead of a spinner.
 * Only a per-tab convenience: the fresh list always replaces it, and any storage error is ignored.
 */
export function rememberModules(orgId: string, items: StudioModuleStateDto[]): void {
  try {
    window.sessionStorage.setItem(key(orgId), JSON.stringify(items.map((m) => [m.id, m.enabled])));
  } catch {
    /* storage unavailable */
  }
}

export function parseRememberedModules(raw: string | null): StudioModuleStateDto[] | undefined {
  if (!raw) return undefined;
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return undefined;
    const items: StudioModuleStateDto[] = [];
    for (const row of rows as unknown[]) {
      const [id, enabled]: unknown[] = Array.isArray(row) ? (row as unknown[]) : [];
      const known = STUDIO_MODULE_IDS.find((m) => m === id);
      if (!known || typeof enabled !== 'boolean') return undefined;
      items.push({ id: known, enabled, updatedAt: null });
    }
    return items;
  } catch {
    return undefined;
  }
}

export function readRememberedModules(orgId: string): StudioModuleStateDto[] | undefined {
  try {
    return parseRememberedModules(window.sessionStorage.getItem(key(orgId)));
  } catch {
    return undefined;
  }
}
