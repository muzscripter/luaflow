'use client';

import {
  hiddenByModules,
  type StudioModuleId,
  type StudioModuleStateDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { apiFetch } from './api';
import { readRememberedModules, rememberModules } from './modules-memory';

export const moduleKeys = {
  list: (orgId: string) => ['orgs', orgId, 'modules'] as const,
};

/** Which optional modules this studio uses (all on until an owner or admin turns one off). */
export function useStudioModules(orgId: string) {
  return useQuery({
    queryKey: moduleKeys.list(orgId),
    queryFn: async () => {
      const { items } = await apiFetch<{ items: StudioModuleStateDto[] }>(`/orgs/${orgId}/modules`);
      rememberModules(orgId, items);
      return items;
    },
    staleTime: 5 * 60_000,
    placeholderData: () => readRememberedModules(orgId),
  });
}

/**
 * Menu items to hide. While the list loads, or if it fails, nothing is hidden: a menu item
 * too many is better than one missing.
 */
export function useHiddenByModules(orgId: string) {
  const modules = useStudioModules(orgId);
  return useMemo(() => hiddenByModules(modules.data ?? []), [modules.data]);
}

export function useSetStudioModule(orgId: string, csrfToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: StudioModuleId; enabled: boolean }) =>
      apiFetch<{ module: StudioModuleStateDto }>(`/orgs/${orgId}/modules/${id}`, {
        method: 'PUT',
        body: { enabled },
        csrfToken,
      }),
    onSuccess: ({ module }) => {
      const next = client
        .getQueryData<StudioModuleStateDto[]>(moduleKeys.list(orgId))
        ?.map((item) => (item.id === module.id ? module : item));
      if (!next) return;
      client.setQueryData(moduleKeys.list(orgId), next);
      rememberModules(orgId, next);
    },
    onSettled: () => client.invalidateQueries({ queryKey: moduleKeys.list(orgId) }),
  });
}
