'use client';

import type {
  AiModelsDto,
  AnswerDownReason,
  ConversationDetailDto,
  CreateCheckpointRequest,
  ConversationSummaryDto,
  StartConversationRequest,
  UpdateConversationRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from './api';

export const conversationKeys = {
  all: (orgId: string) => ['orgs', orgId, 'conversations'] as const,
  list: (orgId: string, q: string, view: ConversationView = 'active') =>
    ['orgs', orgId, 'conversations', 'list', q, view] as const,
  one: (orgId: string, id: string) => ['orgs', orgId, 'conversations', 'one', id] as const,
};

/** The main list, or the conversations the member archived. */
export type ConversationView = 'active' | 'archived';

export function useConversations(orgId: string, q: string, view: ConversationView = 'active') {
  return useQuery({
    queryKey: conversationKeys.list(orgId, q, view),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (view === 'archived') params.set('view', 'archived');
      const search = params.toString();
      return (
        await apiFetch<{ items: ConversationSummaryDto[] }>(
          `/orgs/${orgId}/conversations${search ? `?${search}` : ''}`,
        )
      ).items;
    },
    refetchInterval: (query) => (query.state.data?.some((c) => c.answering) ? 3000 : false),
  });
}

export function useConversation(orgId: string, id: string | undefined) {
  const queryClient = useQueryClient();
  const key = conversationKeys.one(orgId, id ?? '');
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const was = queryClient.getQueryData<ConversationDetailDto>(key);
      const { conversation } = await apiFetch<{ conversation: ConversationDetailDto }>(
        `/orgs/${orgId}/conversations/${id}`,
      );
      // The answer just landed: the sidebar's title and spinner should change with it.
      if (was?.answering && !conversation.answering) {
        void queryClient.invalidateQueries({ queryKey: ['orgs', orgId, 'conversations', 'list'] });
        // A finished run spent credits: refresh the header meter now instead of waiting a minute.
        void queryClient.invalidateQueries({ queryKey: ['orgs', orgId, 'header-credits'] });
      }
      return conversation;
    },
    enabled: Boolean(id),
    refetchInterval: (query) => (query.state.data?.answering ? 1500 : false),
  });
}

/** Rate a conversation answer; stores the turn snapshot for admin review. */
export function useRateAnswer(orgId: string, csrfToken: string, conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      runId: string;
      rating: 1 | -1 | null;
      reason?: AnswerDownReason | null;
      comment?: string | null;
    }) =>
      apiFetch<{ conversation: ConversationDetailDto }>(
        `/orgs/${orgId}/conversations/${conversationId}/runs/${body.runId}/rating`,
        {
          method: 'PUT',
          body: {
            rating: body.rating,
            ...(body.rating === -1 ? { reason: body.reason ?? null } : {}),
            comment: body.comment ?? null,
          },
          csrfToken,
        },
      ),
    onSuccess: ({ conversation }) => {
      queryClient.setQueryData(conversationKeys.one(orgId, conversation.id), conversation);
    },
  });
}

export function useConversationMutations(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const store = (conversation: ConversationDetailDto) => {
    queryClient.setQueryData(conversationKeys.one(orgId, conversation.id), conversation);
    void queryClient.invalidateQueries({ queryKey: ['orgs', orgId, 'conversations', 'list'] });
  };
  return {
    start: useMutation({
      mutationFn: (body: StartConversationRequest) =>
        apiFetch<{ conversation: ConversationDetailDto }>(`/orgs/${orgId}/conversations`, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSuccess: ({ conversation }) => store(conversation),
    }),
    send: useMutation({
      mutationFn: ({ id, text, docIds }: { id: string; text: string; docIds?: string[] }) =>
        apiFetch<{ conversation: ConversationDetailDto }>(
          `/orgs/${orgId}/conversations/${id}/messages`,
          {
            method: 'POST',
            body: { text, ...(docIds?.length ? { docIds } : {}) },
            csrfToken,
          },
        ),
      onSuccess: ({ conversation }) => store(conversation),
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: UpdateConversationRequest }) =>
        apiFetch<{ conversation: ConversationDetailDto }>(`/orgs/${orgId}/conversations/${id}`, {
          method: 'PATCH',
          body,
          csrfToken,
        }),
      onSuccess: ({ conversation }) => store(conversation),
    }),
  };
}

/** Deleting hides the conversation at once and only tells the server when the toast closes. */
export function useDeleteConversationWithUndo(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const lists = { queryKey: ['orgs', orgId, 'conversations', 'list'] };
  const refresh = () => queryClient.invalidateQueries(lists);
  return (conversation: { id: string; title: string }) => {
    for (const [key, data] of queryClient.getQueriesData<ConversationSummaryDto[]>(lists)) {
      if (data)
        queryClient.setQueryData(
          key,
          data.filter((item) => item.id !== conversation.id),
        );
    }
    toast({
      title: 'Conversation deleted',
      description: conversation.title,
      undo: () => void refresh(),
      commit: () => {
        apiFetch<void>(`/orgs/${orgId}/conversations/${conversation.id}`, {
          method: 'DELETE',
          csrfToken,
        }).then(
          () => void refresh(),
          (error: unknown) => {
            void refresh();
            toast({
              title: 'The conversation was not deleted',
              description: error instanceof ApiError ? error.message : 'Try again.',
            });
          },
        );
      },
    });
  };
}

/** What a conversation is called before it has a title: its first words. */
export function displayTitle(conversation: { title: string | null }, firstMessage?: string) {
  if (conversation.title) return conversation.title;
  const words = (firstMessage ?? '').trim().split(/\s+/).slice(0, 8).join(' ');
  return words || 'Untitled conversation';
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const formatTokens = (value: number) => compact.format(value);

export function useAiModels(orgId: string) {
  return useQuery({
    queryKey: ['orgs', orgId, 'ai', 'models'],
    queryFn: () => apiFetch<AiModelsDto>(`/orgs/${orgId}/ai/models`),
    staleTime: 5 * 60_000,
  });
}

/** Conversation checkpoints: mark where a conversation is, go back to it, or drop the mark. */
export function useCheckpointMutations(orgId: string, csrfToken: string, conversationId: string) {
  const queryClient = useQueryClient();
  const base = `/orgs/${orgId}/conversations/${conversationId}/checkpoints`;
  const store = ({ conversation }: { conversation: ConversationDetailDto }) => {
    queryClient.setQueryData(conversationKeys.one(orgId, conversation.id), conversation);
  };
  return {
    mark: useMutation({
      mutationFn: (body: CreateCheckpointRequest) =>
        apiFetch<{ conversation: ConversationDetailDto }>(base, {
          method: 'POST',
          body,
          csrfToken,
        }),
      onSuccess: store,
    }),
    restore: useMutation({
      mutationFn: (checkpointId: string) =>
        apiFetch<{ conversation: ConversationDetailDto }>(`${base}/${checkpointId}/restore`, {
          method: 'POST',
          csrfToken,
        }),
      onSuccess: store,
    }),
    remove: useMutation({
      mutationFn: (checkpointId: string) =>
        apiFetch<{ conversation: ConversationDetailDto }>(`${base}/${checkpointId}`, {
          method: 'DELETE',
          csrfToken,
        }),
      onSuccess: store,
    }),
  };
}
