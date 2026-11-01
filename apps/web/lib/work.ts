'use client';

import type {
  CommandCenterDto,
  CreateReleaseRequest,
  CreateTaskRequest,
  MemberDto,
  ReleaseDetailDto,
  ReleaseDto,
  TaskDetailDto,
  TaskPriorityDto,
  TaskStatusDto,
  TaskSummaryDto,
  UpdateReleaseRequest,
  UpdateTaskRequest,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from './api';

export const workKeys = {
  all: (orgId: string) => ['orgs', orgId, 'work'] as const,
  tasks: (orgId: string, filter: string) => ['orgs', orgId, 'work', 'tasks', filter] as const,
  task: (orgId: string, number: number) => ['orgs', orgId, 'work', 'task', number] as const,
  releases: (orgId: string) => ['orgs', orgId, 'work', 'releases'] as const,
  release: (orgId: string, id: string) => ['orgs', orgId, 'work', 'release', id] as const,
  center: (orgId: string) => ['orgs', orgId, 'work', 'center'] as const,
  members: (orgId: string) => ['orgs', orgId, 'members'] as const,
};

/** The member's own calendar date, so "overdue" follows their timezone. */
export function localToday(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function daysFrom(today: string, date: string): number {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

const shortDate = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const longDate = new Intl.DateTimeFormat('en', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});
const weekday = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' });

export const formatDay = (date: string) => shortDate.format(new Date(`${date}T00:00:00Z`));
export const formatLongDay = (date: string) => longDate.format(new Date(`${date}T00:00:00Z`));

/** "Today", "Tomorrow", "Friday", "Nov 14", "2 days ago". */
export function dueLabel(today: string, date: string): string {
  const days = daysFrom(today, date);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${-days} days ago`;
  if (days < 7) return weekday.format(new Date(`${date}T00:00:00Z`));
  return formatDay(date);
}

export const STATUS_ORDER: TaskStatusDto[] = [
  'IN_PROGRESS',
  'IN_REVIEW',
  'TODO',
  'BACKLOG',
  'DONE',
  'CANCELED',
];
export const BOARD_COLUMNS: TaskStatusDto[] = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
];

export const STATUS_LABEL: Record<TaskStatusDto, string> = {
  BACKLOG: 'Backlog',
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  CANCELED: 'Canceled',
};

export const PRIORITY_ORDER: TaskPriorityDto[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'];
export const PRIORITY_LABEL: Record<TaskPriorityDto, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  NONE: 'No priority',
};

export const RELEASE_STATUS_LABEL: Record<ReleaseDto['status'], string> = {
  PLANNED: 'Planned',
  IN_PROGRESS: 'In progress',
  RELEASED: 'Released',
  CANCELED: 'Canceled',
};

export const isOpenStatus = (status: TaskStatusDto) => status !== 'DONE' && status !== 'CANCELED';

export function useCommandCenter(orgId: string) {
  return useQuery({
    queryKey: workKeys.center(orgId),
    queryFn: () =>
      apiFetch<CommandCenterDto>(`/orgs/${orgId}/command-center?today=${localToday()}`),
  });
}

export function useTasks(orgId: string, filter: Record<string, string | undefined> = {}) {
  const params = new URLSearchParams(
    Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  return useQuery({
    queryKey: workKeys.tasks(orgId, params),
    queryFn: async () =>
      (await apiFetch<{ items: TaskSummaryDto[] }>(`/orgs/${orgId}/tasks?${params}`)).items,
  });
}

export function useTask(orgId: string, number: number) {
  return useQuery({
    queryKey: workKeys.task(orgId, number),
    queryFn: async () =>
      (await apiFetch<{ task: TaskDetailDto }>(`/orgs/${orgId}/tasks/by-number/${number}`)).task,
    enabled: Number.isInteger(number) && number > 0,
  });
}

export function useReleases(orgId: string) {
  return useQuery({
    queryKey: workKeys.releases(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: ReleaseDto[] }>(`/orgs/${orgId}/releases?today=${localToday()}`))
        .items,
  });
}

export function useRelease(orgId: string, releaseId: string) {
  return useQuery({
    queryKey: workKeys.release(orgId, releaseId),
    queryFn: async () =>
      (
        await apiFetch<{ release: ReleaseDetailDto }>(
          `/orgs/${orgId}/releases/${releaseId}?today=${localToday()}`,
        )
      ).release,
  });
}

export function useMembers(orgId: string) {
  return useQuery({
    queryKey: workKeys.members(orgId),
    queryFn: async () => (await apiFetch<{ items: MemberDto[] }>(`/orgs/${orgId}/members`)).items,
    staleTime: 60_000,
  });
}

/** Mutations refresh every work view in the studio; lists are small and this keeps them honest. */
/**
 * Deletes a task with a few seconds to take it back: the task leaves every list at once, a toast
 * offers Undo, and the delete is only sent when the toast closes without it.
 */
/**
 * Deletes several tasks with one Undo, the same way as one: they leave every list at once and
 * the deletes are only sent when the toast closes without Undo.
 */
export function useDeleteTasksWithUndo(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return (tasks: { id: string }[], title: string) => {
    if (tasks.length === 0) return;
    const ids = new Set(tasks.map((task) => task.id));
    const lists = { queryKey: ['orgs', orgId, 'work', 'tasks'] };
    void queryClient.cancelQueries(lists);
    for (const [key, data] of queryClient.getQueriesData<TaskSummaryDto[]>(lists)) {
      if (data)
        queryClient.setQueryData(
          key,
          data.filter((item) => !ids.has(item.id)),
        );
    }
    const refresh = () => queryClient.invalidateQueries({ queryKey: workKeys.all(orgId) });
    toast({
      title,
      undo: () => void refresh(),
      commit: () => {
        void Promise.allSettled(
          [...ids].map((id) =>
            apiFetch<void>(`/orgs/${orgId}/tasks/${id}`, { method: 'DELETE', csrfToken }),
          ),
        ).then((results) => {
          void refresh();
          const failed = results.filter((r) => r.status === 'rejected').length;
          if (failed > 0)
            toast({
              title: `${failed} ${failed === 1 ? 'task was' : 'tasks were'} not deleted`,
              description: 'Try again.',
            });
        });
      },
    });
  };
}

export function useDeleteTaskWithUndo(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return (task: { id: string }, label: string) => {
    const lists = { queryKey: ['orgs', orgId, 'work', 'tasks'] };
    void queryClient.cancelQueries(lists);
    for (const [key, data] of queryClient.getQueriesData<TaskSummaryDto[]>(lists)) {
      if (data)
        queryClient.setQueryData(
          key,
          data.filter((item) => item.id !== task.id),
        );
    }
    const refresh = () => queryClient.invalidateQueries({ queryKey: workKeys.all(orgId) });
    toast({
      title: `Deleted ${label}`,
      undo: () => void refresh(),
      commit: () => {
        apiFetch<void>(`/orgs/${orgId}/tasks/${task.id}`, { method: 'DELETE', csrfToken }).then(
          () => void refresh(),
          (error: unknown) => {
            void refresh();
            toast({
              title: `${label} was not deleted`,
              description: error instanceof ApiError ? error.message : 'Try again.',
            });
          },
        );
      },
    });
  };
}

export function useWorkMutations(orgId: string, csrfToken: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: workKeys.all(orgId) });

  const createTask = useMutation({
    mutationFn: (body: CreateTaskRequest) =>
      apiFetch<{ task: TaskDetailDto }>(`/orgs/${orgId}/tasks`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: refresh,
  });

  const updateTask = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateTaskRequest }) =>
      apiFetch<{ task: TaskDetailDto }>(`/orgs/${orgId}/tasks/${id}`, {
        method: 'PATCH',
        body,
        csrfToken,
      }),
    onMutate: async ({ id, body }) => {
      // Move the card immediately on boards and lists; the refetch settles the truth.
      await queryClient.cancelQueries({ queryKey: ['orgs', orgId, 'work', 'tasks'] });
      const snapshots = queryClient.getQueriesData<TaskSummaryDto[]>({
        queryKey: ['orgs', orgId, 'work', 'tasks'],
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<TaskSummaryDto[]>(
          key,
          data.map((task) =>
            task.id === id
              ? {
                  ...task,
                  ...(body.status ? { status: body.status } : {}),
                  ...(body.priority ? { priority: body.priority } : {}),
                  ...(body.rank !== undefined ? { rank: body.rank } : {}),
                }
              : task,
          ),
        );
      }
      return { snapshots };
    },
    onError: (_error, _vars, context) => {
      for (const [key, data] of context?.snapshots ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: refresh,
  });

  const comment = useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      apiFetch(`/orgs/${orgId}/tasks/${id}/comments`, {
        method: 'POST',
        body: { body },
        csrfToken,
      }),
    onSuccess: refresh,
  });

  const addDependency = useMutation({
    mutationFn: ({ id, blockedById }: { id: string; blockedById: string }) =>
      apiFetch<{ task: TaskDetailDto }>(`/orgs/${orgId}/tasks/${id}/dependencies`, {
        method: 'POST',
        body: { blockedById },
        csrfToken,
      }),
    onSuccess: refresh,
  });

  const removeDependency = useMutation({
    mutationFn: ({ id, blockedById }: { id: string; blockedById: string }) =>
      apiFetch<{ task: TaskDetailDto }>(`/orgs/${orgId}/tasks/${id}/dependencies/${blockedById}`, {
        method: 'DELETE',
        csrfToken,
      }),
    onSuccess: refresh,
  });

  const createRelease = useMutation({
    mutationFn: (body: CreateReleaseRequest) =>
      apiFetch<{ release: ReleaseDetailDto }>(`/orgs/${orgId}/releases`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: refresh,
  });

  const updateRelease = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateReleaseRequest }) =>
      apiFetch<{ release: ReleaseDetailDto }>(`/orgs/${orgId}/releases/${id}`, {
        method: 'PATCH',
        body,
        csrfToken,
      }),
    onSuccess: refresh,
  });

  const taskFromFinding = useMutation({
    mutationFn: ({ projectId, findingId }: { projectId: string; findingId: string }) =>
      apiFetch<{ task: TaskDetailDto; created: boolean }>(
        `/orgs/${orgId}/projects/${projectId}/findings/${findingId}/task`,
        { method: 'POST', csrfToken },
      ),
    onSuccess: refresh,
  });

  return {
    createTask,
    updateTask,
    comment,
    addDependency,
    removeDependency,
    createRelease,
    updateRelease,
    taskFromFinding,
  };
}

/** Rank that places a card between two neighbours in a column. */
export function rankBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return 1024;
  if (before === undefined) return (after as number) - 1024;
  if (after === undefined) return before + 1024;
  return (before + after) / 2;
}

/** Short studio prefix for task keys, e.g. "NOR-12" for Northwind. Stable for a slug. */
export function taskPrefix(slug: string): string {
  const letters = slug
    .replace(/[^a-z]/gi, '')
    .slice(0, 3)
    .toUpperCase();
  return letters.length > 0 ? letters : 'LF';
}
