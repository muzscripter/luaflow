import type { InboxItemDto } from '@luaflow/contracts';
import { expect, it } from 'vitest';
import { groupMessages } from './inbox-groups';

const item = (
  key: string,
  kind: InboxItemDto['kind'],
  day: string,
  game?: string,
): InboxItemDto => ({
  key,
  kind,
  title: key,
  preview: '',
  body: [],
  bullets: [],
  actions: [],
  link: null,
  level: null,
  from: 'Studio',
  path: null,
  ask: game ? { orgId: '0', projectId: game, question: 'Why?' } : null,
  createdAt: `${day}T00:00:00.000Z`,
  read: false,
  archived: false,
});

it('groups alerts for the same game under the newest, and leaves other messages alone', () => {
  const groups = groupMessages([
    item('alert:a:3', 'ALERT', '2026-10-03', 'a'),
    item('welcome', 'WELCOME', '2026-10-02'),
    item('alert:b:2', 'ALERT', '2026-10-02', 'b'),
    item('alert:a:1', 'ALERT', '2026-10-01', 'a'),
    item('alert:a:2', 'ALERT', '2026-10-02', 'a'),
  ]);
  expect(groups.map((g) => [g.head.key, g.rest.map((r) => r.key)])).toEqual([
    ['alert:a:3', ['alert:a:2', 'alert:a:1']],
    ['welcome', []],
    ['alert:b:2', []],
  ]);
});
