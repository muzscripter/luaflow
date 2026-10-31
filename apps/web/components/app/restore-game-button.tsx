'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArchiveRestore, Loader2 } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';

/** Brings an archived game back to the studio's lists. */
export function RestoreGameButton({
  projectId,
  name,
  size = 'sm',
  onRestored,
}: {
  projectId: string;
  name: string;
  size?: 'sm' | 'md';
  onRestored?: (projectId: string) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const queryClient = useQueryClient();
  const toast = useToast();
  const restore = useMutation({
    mutationFn: () =>
      apiFetch<{ project: ProjectDto }>(`/orgs/${org.id}/projects/${projectId}/restore`, {
        method: 'POST',
        csrfToken,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
      toast({ title: `${name} restored`, tone: 'success' });
      onRestored?.(projectId);
    },
    onError: (error) => toast.fromError(error, `${name} was not restored`),
  });
  if (!can('project.archive')) return null;
  return (
    <Button
      size={size}
      variant="secondary"
      disabled={restore.isPending}
      onClick={() => restore.mutate()}
    >
      {restore.isPending ? (
        <Loader2 className="animate-spin" aria-hidden />
      ) : (
        <ArchiveRestore aria-hidden />
      )}
      Restore
    </Button>
  );
}
