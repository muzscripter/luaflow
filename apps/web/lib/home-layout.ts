/**
 * Studio Home cards a member can reorder or hide. Defaults follow the six questions
 * (How → Changed → Why → Coordinator → Person → Next); see docs/brain-unification-plan.
 */

function readJson(key: string): unknown {
  try {
    if (typeof window === 'undefined') return undefined;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return undefined;
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Prefs are a convenience; losing them is fine.
  }
}
export const HOME_CARDS = [
  { id: 'kpis', label: 'Work this week', question: 'How is it doing?' },
  { id: 'games', label: 'Games', question: 'How is it doing?' },
  {
    id: 'market',
    label: 'Market trend insights',
    question: 'What changed across tracked Roblox games?',
  },
  { id: 'signals', label: 'Game signals', question: 'What changed?' },
  { id: 'attention', label: 'Needs attention', question: 'Why · what should we focus on?' },
  { id: 'runs', label: 'Running now', question: 'What is the Coordinator monitoring?' },
  {
    id: 'conversations',
    label: 'Recent conversations',
    question: 'What is the Coordinator monitoring?',
  },
  { id: 'proposals', label: 'Waiting for you', question: 'What needs a person?' },
  { id: 'myWork', label: 'My work', question: 'What needs a person?' },
  { id: 'workload', label: 'Team workload', question: 'What needs a person?' },
  { id: 'releases', label: 'Upcoming updates', question: 'What should we do next?' },
  { id: 'activity', label: 'Team activity', question: 'What should we do next?' },
] as const;

export type HomeCardId = (typeof HOME_CARDS)[number]['id'];

export const HOME_CARD_IDS: readonly HomeCardId[] = HOME_CARDS.map((card) => card.id);

export interface HomeLayout {
  /** Card ids in display order. Unknown ids are dropped; missing ones append in default order. */
  order: HomeCardId[];
  /** Hidden card ids. */
  hidden: HomeCardId[];
}

const DEFAULT_ORDER: HomeCardId[] = [...HOME_CARD_IDS];

export function defaultHomeLayout(): HomeLayout {
  return { order: [...DEFAULT_ORDER], hidden: [] };
}

function isCardId(value: unknown): value is HomeCardId {
  return typeof value === 'string' && (HOME_CARD_IDS as readonly string[]).includes(value);
}

/** Normalize a stored layout: unique known ids, defaults for anything missing. */
export function normalizeHomeLayout(raw: unknown): HomeLayout {
  const base = defaultHomeLayout();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as { order?: unknown; hidden?: unknown };
  const seen = new Set<HomeCardId>();
  const order: HomeCardId[] = [];
  if (Array.isArray(record.order)) {
    for (const id of record.order) {
      if (isCardId(id) && !seen.has(id)) {
        order.push(id);
        seen.add(id);
      }
    }
  }
  for (const id of DEFAULT_ORDER) {
    if (!seen.has(id)) order.push(id);
  }
  const hidden: HomeCardId[] = [];
  if (Array.isArray(record.hidden)) {
    for (const id of record.hidden) {
      if (isCardId(id) && !hidden.includes(id)) hidden.push(id);
    }
  }
  return { order, hidden };
}

export function homeLayoutKey(orgId: string): string {
  return `shiplua:home-layout:${orgId}`;
}

export function loadHomeLayout(orgId: string): HomeLayout {
  return normalizeHomeLayout(readJson(homeLayoutKey(orgId)));
}

export function saveHomeLayout(orgId: string, layout: HomeLayout): void {
  writeJson(homeLayoutKey(orgId), normalizeHomeLayout(layout));
}

export function moveHomeCard(order: HomeCardId[], from: number, to: number): HomeCardId[] {
  if (from === to || from < 0 || to < 0 || from >= order.length || to >= order.length) {
    return order;
  }
  const next = [...order];
  const [item] = next.splice(from, 1);
  if (!item) return order;
  next.splice(to, 0, item);
  return next;
}

export function toggleHomeCardHidden(hidden: HomeCardId[], id: HomeCardId): HomeCardId[] {
  return hidden.includes(id) ? hidden.filter((item) => item !== id) : [...hidden, id];
}

export function homeCardLabel(id: HomeCardId): string {
  return HOME_CARDS.find((card) => card.id === id)?.label ?? id;
}
