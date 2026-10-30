/**
 * The Brain page's tabs, and where the old Agents and approvals links land on it. Ask is the
 * default, so it has no `tab` in the URL.
 */
export const BRAIN_TABS = [
  { value: 'ask', label: 'Ask' },
  { value: 'specialists', label: 'Specialists' },
  { value: 'runs', label: 'Runs' },
  { value: 'monitoring', label: 'Monitoring' },
  { value: 'approvals', label: 'Approvals' },
  { value: 'library', label: 'Library' },
] as const;
export type BrainTab = (typeof BRAIN_TABS)[number]['value'];

/** Old tab names that still open the matching Brain tab. */
const ALIASES: Record<string, BrainTab> = {
  chat: 'ask',
  agents: 'specialists',
  scheduled: 'monitoring',
};

export function brainTab(raw: string | null | undefined): BrainTab {
  if (!raw) return 'ask';
  return ALIASES[raw] ?? BRAIN_TABS.find((tab) => tab.value === raw)?.value ?? 'ask';
}

/** Query string for one Brain tab, keeping the run or conversation it points at. */
export function brainSearch(tab: BrainTab, extra: { run?: string; c?: string } = {}): string {
  const search = new URLSearchParams();
  if (tab !== 'ask') search.set('tab', tab);
  if (tab === 'runs' && extra.run) search.set('run', extra.run);
  if (tab === 'ask' && extra.c) search.set('c', extra.c);
  const query = search.toString();
  return query ? `?${query}` : '';
}

/**
 * Where an old /operations URL goes on the Brain page. Its default tab was Agents, so a bare
 * /operations opens Specialists.
 */
export function operationsTarget(params: Record<string, string | string[] | undefined>): string {
  const one = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const raw = one('tab');
  const known = raw !== undefined && (raw in ALIASES || BRAIN_TABS.some((t) => t.value === raw));
  const tab = known ? brainTab(raw) : 'specialists';
  const run = one('run');
  const c = one('c');
  return `/ai${brainSearch(tab, { ...(run ? { run } : {}), ...(c ? { c } : {}) })}`;
}
