'use client';

import type { InboxMarkRequest, InboxResponse, InboxTargetDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { messageUnread } from './inbox-items';

export {
  MESSAGE_KINDS,
  RELEASE_NOTE_KINDS,
  isInboxMessage,
  messageItems,
  messageUnread,
  releaseNoteItems,
} from './inbox-items';

export const inboxKeys = {
  all: ['inbox'] as const,
  list: ['inbox', 'list'] as const,
  unread: ['inbox', 'unread'] as const,
};

/** The signed-in person's inbox. It is per person, not per studio. */
export function useInbox() {
  return useQuery({
    queryKey: inboxKeys.list,
    queryFn: () => apiFetch<InboxResponse>('/inbox'),
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  });
}

/**
 * Unread messages for the sidebar badge. Release notes are excluded; the count comes from the
 * inbox list so What's new does not inflate it. Gifts and admin messages count once their kind
 * is added to MESSAGE_KINDS.
 */
export function useInboxUnread() {
  const inbox = useInbox();
  return {
    data: inbox.data ? messageUnread(inbox.data.items) : undefined,
    isPending: inbox.isPending,
  };
}

export function useInboxMutations(csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: inboxKeys.all });
  return {
    mark: useMutation({
      mutationFn: (body: InboxMarkRequest) =>
        apiFetch<void>('/inbox/mark', { method: 'POST', body, csrfToken }),
      onMutate: async (body) => {
        // Reading an item should feel instant; the server confirms on refresh.
        await queryClient.cancelQueries({ queryKey: inboxKeys.list });
        const previous = queryClient.getQueryData<InboxResponse>(inboxKeys.list);
        if (previous) {
          const keys = new Set(body.keys);
          const items = previous.items.map((item) =>
            keys.has(item.key)
              ? {
                  ...item,
                  ...(body.read !== undefined ? { read: body.read } : {}),
                  ...(body.archived !== undefined
                    ? { archived: body.archived, ...(body.archived ? { read: true } : {}) }
                    : {}),
                }
              : item,
          );
          const unread = items.filter((item) => !item.read && !item.archived).length;
          queryClient.setQueryData<InboxResponse>(inboxKeys.list, { items, unread });
          queryClient.setQueryData<number>(inboxKeys.unread, unread);
        }
        return { previous };
      },
      onError: (_error, _body, context) => {
        if (context?.previous) queryClient.setQueryData(inboxKeys.list, context.previous);
      },
      onSettled: refresh,
    }),
    readAll: useMutation({
      mutationFn: () => apiFetch<void>('/inbox/read-all', { method: 'POST', csrfToken }),
      onSettled: refresh,
    }),
  };
}

/** Where an inbox action goes. Dashboard pages are inside the current studio. */
export function inboxTargetHref(target: InboxTargetDto, href: (path: string) => string): string {
  switch (target) {
    case 'changelog':
      return '/changelog';
    case 'status':
      return '/status';
    case 'integrations':
      return href('/integrations');
    case 'settings':
      return href('/settings?tab=studio');
    case 'team':
      return href('/team');
    case 'ai':
      return href('/ai');
    case 'help':
      return href('/help');
  }
}
