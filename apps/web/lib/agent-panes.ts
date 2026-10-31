/** Most chats open side by side on the Agents page. */
export const MAX_PANES = 4;

/** The chats open on the page, from `?chats=a,b`: known Agent ids only, at most four. */
export function parsePanes(value: string | null, known: Set<string>): string[] {
  if (!value) return [];
  const ids = value.split(',').filter((id) => known.has(id));
  return [...new Set(ids)].slice(0, MAX_PANES);
}

/** Opens an Agent's chat: replaces the only pane, or adds a pane when splitting. */
export function withPane(panes: string[], id: string, split: boolean): string[] {
  if (panes.includes(id)) return panes;
  if (!split || panes.length === 0) return [id];
  return [...panes, id].slice(-MAX_PANES);
}
