'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useShellLayout } from '@/components/app/shell-layout';
import { LG_QUERY, useMediaQuery } from '@/components/dash/use-media-query';
import { useToast } from '@/components/ui/toaster';
import { useActiveProject } from '@/lib/active-project';
import { ApiError } from '@/lib/api';
import { useConversationMutations } from '@/lib/conversations';
import { useAgentPanelAvailable } from './agent-dock';

/**
 * One way to ask Brain from anywhere in the app: the side panel on a wide screen, and a new chat
 * on the AI page on a phone (where the panel does not show). Null when the member may not ask.
 */
export function useAskBrain(): ((question: string) => void) | null {
  const { org, csrfToken, href, can } = useOrg();
  const layout = useShellLayout();
  const panel = useAgentPanelAvailable();
  const wide = useMediaQuery(LG_QUERY);
  const router = useRouter();
  const toast = useToast();
  const { project } = useActiveProject(org.id);
  const { start } = useConversationMutations(org.id, csrfToken);
  const allowed = can('agent.run.create');

  return useMemo(() => {
    if (!allowed) return null;
    if (panel && wide) return (question: string) => layout.askAgent(question);
    return (question: string) =>
      start.mutate(
        { text: question, ...(project ? { projectId: project.id } : {}) },
        {
          onSuccess: ({ conversation }) => router.push(href(`/ai?c=${conversation.id}`)),
          onError: (error) =>
            toast({
              title: 'The question was not sent',
              description: error instanceof ApiError ? error.body.message : 'Try again.',
            }),
        },
      );
    // `start` and `toast` are stable enough; the rest decides which path is used.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, panel, wide, layout.askAgent, project?.id, href]);
}
