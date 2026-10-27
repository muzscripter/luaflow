'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useCallback, useSyncExternalStore } from 'react';
import { useProjects } from './queries';

/*
 * The experience the member is focused on, remembered per studio on this browser. It only
 * narrows what the app shows first and what the assistant is told; every page still works for
 * the whole studio, and the server never trusts it.
 */

const listeners = new Set<() => void>();
/** Used when the browser blocks storage, so a pick still holds until the page reloads. */
const memory = new Map<string, string>();
const storageKey = (orgId: string) => `shiplua.project.${orgId}`;

function read(orgId: string): string {
  try {
    return localStorage.getItem(storageKey(orgId)) ?? '';
  } catch {
    return memory.get(orgId) ?? '';
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useActiveProject(orgId: string): {
  project: ProjectDto | null;
  projects: ProjectDto[];
  setProjectId: (id: string) => void;
} {
  const stored = useSyncExternalStore(
    subscribe,
    () => read(orgId),
    () => '',
  );
  const projects = (useProjects(orgId).data ?? []).filter((p) => p.status === 'ACTIVE');
  const setProjectId = useCallback(
    (id: string) => {
      try {
        if (id) localStorage.setItem(storageKey(orgId), id);
        else localStorage.removeItem(storageKey(orgId));
      } catch {
        memory.set(orgId, id);
      }
      for (const listener of listeners) listener();
    },
    [orgId],
  );
  // A project that was archived or deleted falls back to the whole studio.
  const project = projects.find((p) => p.id === stored) ?? null;
  return { project, projects, setProjectId };
}
