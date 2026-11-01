/**
 * Studio Home cards a member can reorder or hide. Each card answers one of the six Home
 * questions (lib/home-questions.ts) and shows under it; the order applies within a question.
 */

import { HOME_QUESTIONS, type HomeQuestionId } from './home-questions';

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
  { id: 'vitals', label: 'Key numbers this week', question: 'how' },
  { id: 'realtime', label: 'Players right now', question: 'how' },
  { id: 'games', label: 'Games', question: 'how' },
  { id: 'monetization', label: 'Purchases in code', question: 'how' },
  { id: 'changes', label: 'Numbers that moved', question: 'changed' },
  { id: 'activity', label: 'Team activity', question: 'changed' },
  { id: 'market', label: 'Market trend insights', question: 'changed' },
  { id: 'signals', label: 'What lines up', question: 'why' },
  { id: 'conversations', label: 'Recent conversations', question: 'why' },
  { id: 'attention', label: 'Needs attention', question: 'focus' },
  { id: 'kpis', label: 'Work this week', question: 'focus' },
  { id: 'done', label: 'Tasks done per day', question: 'focus' },
  { id: 'myWork', label: 'My work', question: 'focus' },
  { id: 'releases', label: 'Upcoming updates', question: 'focus' },
  { id: 'workload', label: 'Team workload', question: 'focus' },
  { id: 'watchers', label: 'Agents on a schedule', question: 'monitored' },
  { id: 'reviews', label: 'Code reviews', question: 'monitored' },
  { id: 'proposals', label: 'Waiting for you', question: 'queue' },
  { id: 'runs', label: 'Running now', question: 'queue' },
  { id: 'upcoming', label: 'Next scheduled runs', question: 'queue' },
] as const satisfies readonly { id: string; label: string; question: HomeQuestionId }[];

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

export function homeCardQuestion(id: HomeCardId): HomeQuestionId {
  return HOME_CARDS.find((card) => card.id === id)?.question ?? 'how';
}

/** The question a card sits under, for the Customize list. */
export function homeCardQuestionTitle(id: HomeCardId): string {
  const question = homeCardQuestion(id);
  return HOME_QUESTIONS.find((q) => q.id === question)?.title ?? '';
}

/** Visible cards of one question, in the member's order. */
export function cardsForQuestion(layout: HomeLayout, question: HomeQuestionId): HomeCardId[] {
  return layout.order.filter(
    (id) => homeCardQuestion(id) === question && !layout.hidden.includes(id),
  );
}

/** A card id from a URL hash such as "#reviews", so old routes can land on their card. */
export function cardFromHash(hash: string): HomeCardId | null {
  const id = decodeURIComponent(hash.replace(/^#/, ''));
  return isCardId(id) ? id : null;
}

export function homeCardLabel(id: HomeCardId): string {
  return HOME_CARDS.find((card) => card.id === id)?.label ?? id;
}
