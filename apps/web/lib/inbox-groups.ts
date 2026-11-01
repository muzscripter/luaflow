import type { InboxItemDto } from '@luaflow/contracts';

/**
 * Alerts for the same game group under the newest one, so a noisy week reads as
 * "Crash spike · 3 alerts" instead of three rows. Other messages stay as they are. Order is kept:
 * a group sits where its newest alert sits.
 */
export interface MessageGroup {
  head: InboxItemDto;
  /** Older alerts for the same game, newest first. */
  rest: InboxItemDto[];
}

export function groupMessages(items: InboxItemDto[]): MessageGroup[] {
  const groups: MessageGroup[] = [];
  const byGame = new Map<string, MessageGroup>();
  const sorted = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const order = new Map(items.map((item, i) => [item.key, i]));
  for (const item of sorted) {
    const game = item.kind === 'ALERT' ? item.ask?.projectId : undefined;
    const found = game ? byGame.get(game) : undefined;
    if (found) {
      found.rest.push(item);
      continue;
    }
    const group = { head: item, rest: [] };
    if (game) byGame.set(game, group);
    groups.push(group);
  }
  // Keep the list's own order for the heads.
  return groups.sort((a, b) => order.get(a.head.key)! - order.get(b.head.key)!);
}
