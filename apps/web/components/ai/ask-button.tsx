'use client';

import { Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { useConversationMutations } from '@/lib/conversations';

/**
 * Starts a conversation with a prepared question about one record and opens it in the AI
 * workspace. The question is plain text the member can read on the button's page first.
 */
export function AskAiButton({
  question,
  projectId,
  releaseId,
  children = 'Investigate with AI',
  size = 'sm',
  variant = 'secondary',
}: {
  question: string;
  projectId?: string;
  releaseId?: string;
  children?: React.ReactNode;
  size?: 'sm' | 'md';
  variant?: 'secondary' | 'brand' | 'ghost';
}) {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const { start } = useConversationMutations(org.id, csrfToken);
  if (!can('agent.run.create')) return null;
  return (
    <Button
      size={size}
      variant={variant}
      disabled={start.isPending}
      onClick={() =>
        start.mutate(
          {
            text: question,
            ...(projectId ? { projectId } : {}),
            ...(releaseId ? { releaseId } : {}),
          },
          {
            onSuccess: ({ conversation }) => router.push(href(`/ai?c=${conversation.id}`)),
            onError: (error) =>
              toast({
                title: 'The question was not sent',
                description: error instanceof ApiError ? error.body.message : 'Try again.',
              }),
          },
        )
      }
    >
      <Sparkles aria-hidden className="size-3.5" />
      {children}
    </Button>
  );
}
