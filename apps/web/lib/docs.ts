'use client';

import type {
  CreateDocRequest,
  DocDto,
  DocKind,
  DocSummaryDto,
  GenerateDocRequest,
  GenerateDocResponseDto,
  UpdateDocRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

export const docKeys = {
  all: (orgId: string) => ['orgs', orgId, 'docs'] as const,
  list: (orgId: string, kind: DocKind | null) => ['orgs', orgId, 'docs', 'list', kind] as const,
  linked: (orgId: string, link: DocLinkFilter) =>
    ['orgs', orgId, 'docs', 'list', 'linked', link] as const,
  one: (orgId: string, docId: string) => ['orgs', orgId, 'docs', docId] as const,
};

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  DESIGN: 'Design doc',
  SPEC: 'Update spec',
  PLAN: 'Plan',
  REPORT: 'Report',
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

/** Docs about one update, LiveOps event or experience, for the panels on their pages. */
export interface DocLinkFilter {
  releaseId?: string;
  eventId?: string;
  projectId?: string;
}

export function useLinkedDocs(orgId: string, link: DocLinkFilter) {
  const query = new URLSearchParams(
    Object.entries(link).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  return useQuery({
    queryKey: docKeys.linked(orgId, link),
    queryFn: () =>
      apiFetch<{ items: DocSummaryDto[] }>(`/orgs/${orgId}/docs?${query}`).then(
        (response) => response.items,
      ),
  });
}

/** Asks the assistant to write a doc; returns the conversation that is writing it. */
export function useGenerateDoc(orgId: string, csrfToken: string) {
  return useMutation({
    mutationFn: (input: GenerateDocRequest) =>
      apiFetch<GenerateDocResponseDto>(`/orgs/${orgId}/docs/generate`, {
        method: 'POST',
        body: input,
        csrfToken,
      }),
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
