import type { InboxItemDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { isInboxMessage, messageUnread, releaseNoteItems } from './inbox-items';

function item(partial: Pick<InboxItemDto, 'key' | 'kind'> & Partial<InboxItemDto>): InboxItemDto {
  return {
    title: partial.key,
    preview: '',
    body: [],
    bullets: [],
    actions: [],
    link: null,
    level: null,
    from: 'ShipLua',
    path: null,
    ask: null,
    createdAt: '2026-10-28T00:00:00.000Z',
    read: false,
    archived: false,
    ...partial,
  };
}

describe('inbox message split', () => {
  const items = [
    item({ key: 'welcome', kind: 'WELCOME' }),
    item({ key: 'log', kind: 'CHANGELOG' }),
    item({ key: 'task', kind: 'ASSIGNED', read: true }),
  ];

  it('keeps release notes out of the unread count', () => {
    expect(messageUnread(items)).toBe(1);
    expect(isInboxMessage('CHANGELOG')).toBe(false);
    expect(isInboxMessage('ASSIGNED')).toBe(true);
    expect(releaseNoteItems(items).map((entry) => entry.key)).toEqual(['log']);
  });
});
