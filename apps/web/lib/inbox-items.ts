import type { InboxItemDto, InboxKindDto } from '@luaflow/contracts';

/**
 * Product release notes. They live in What's new and do not count as unread messages.
 * Gifts, admin messages, feedback replies and account notices are not release notes;
 * add their kinds to MESSAGE_KINDS when that store lands.
 */
export const RELEASE_NOTE_KINDS: ReadonlySet<InboxKindDto> = new Set(['CHANGELOG']);

/** Kinds that belong in the message list and the unread badge. */
export const MESSAGE_KINDS = [
  'WELCOME',
  'ANNOUNCEMENT',
  'REPORT',
  'INVITATION',
  'ASSIGNED',
  'ALERT',
] as const satisfies readonly InboxKindDto[];

const MESSAGE_KIND_SET: ReadonlySet<string> = new Set(MESSAGE_KINDS);

/** True for a real inbox message. Release notes return false. */
export function isInboxMessage(kind: InboxKindDto): boolean {
  return MESSAGE_KIND_SET.has(kind);
}

export function messageItems(items: readonly InboxItemDto[]): InboxItemDto[] {
  return items.filter((item) => isInboxMessage(item.kind));
}

export function releaseNoteItems(items: readonly InboxItemDto[]): InboxItemDto[] {
  return items.filter((item) => RELEASE_NOTE_KINDS.has(item.kind));
}

/** Unread count for the sidebar badge: messages only, never release notes. */
export function messageUnread(items: readonly InboxItemDto[]): number {
  return messageItems(items).filter((item) => !item.read && !item.archived).length;
}
