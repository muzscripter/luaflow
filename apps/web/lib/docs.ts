'use client';

import type {
  CreateDocRequest,
  DocDto,
  DocKind,
  DocSummaryDto,
  UpdateDocRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const docKeys = {
  all: (orgId: string) => ['orgs', orgId, 'docs'] as const,
  list: (orgId: string, kind: DocKind | null) => ['orgs', orgId, 'docs', 'list', kind] as const,
  one: (orgId: string, docId: string) => ['orgs', orgId, 'docs', docId] as const,
};

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  DESIGN: 'Design doc',
  CASE_STUDY: 'Case study',
  POSTMORTEM: 'Postmortem',
  NOTES: 'Notes',
};

export function useDocs(orgId: string, kind: DocKind | null = null) {
  return useQuery({
    queryKey: docKeys.list(orgId, kind),
    queryFn: () =>
      apiFetch<{ items: DocSummaryDto[] }>(
        `/orgs/${orgId}/docs${kind ? `?kind=${kind}` : ''}`,
      ).then((response) => response.items),
  });
}

export function useDoc(orgId: string, docId: string) {
  return useQuery({
    queryKey: docKeys.one(orgId, docId),
    queryFn: () =>
      apiFetch<{ doc: DocDto }>(`/orgs/${orgId}/docs/${docId}`).then((response) => response.doc),
  });
}

export function useCreateDoc(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateDocRequest) =>
      apiFetch<{ doc: DocDto }>(`/orgs/${orgId}/docs`, {
        method: 'POST',
        body: input,
        csrfToken,
      }).then((response) => response.doc),
    onSuccess: (doc) => {
      queryClient.setQueryData(docKeys.one(orgId, doc.id), doc);
      return queryClient.invalidateQueries({ queryKey: docKeys.all(orgId) });
    },
  });
}

export function useUpdateDoc(orgId: string, docId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateDocRequest) =>
      apiFetch<{ doc: DocDto }>(`/orgs/${orgId}/docs/${docId}`, {
        method: 'PATCH',
        body: input,
        csrfToken,
      }).then((response) => response.doc),
    onSuccess: (doc) => {
      queryClient.setQueryData(docKeys.one(orgId, docId), doc);
      return queryClient.invalidateQueries({
        queryKey: docKeys.all(orgId),
        predicate: (query) => query.queryKey[3] === 'list',
      });
    },
  });
}

export function useArchiveDoc(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (docId: string) =>
      apiFetch<void>(`/orgs/${orgId}/docs/${docId}`, { method: 'DELETE', csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: docKeys.all(orgId) }),
  });
}
