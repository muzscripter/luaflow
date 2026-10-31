'use client';

import { Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { DialogShell } from '@/components/ui/dialog';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Composer } from '@/components/ops/conversations';
import { Kbd } from '@/components/ui/misc';
import { useActiveProject } from '@/lib/active-project';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useConversationMutations } from '@/lib/conversations';

/**
 * "Ask shipLua" from anywhere: a small dialog that starts a conversation about the experience
 * picked in the sidebar and opens it in the AI workspace. Cmd+K or Ctrl+K opens it.
 */
const noop = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function QuickAsk({
  className,
  onStarted,
  hotkey = true,
  compact = false,
}: {
  className?: string;
  /** After the conversation started, e.g. to close the phone drawer. */
  onStarted?: () => void;
  /** Only one mounted instance may listen for the shortcut. */
  hotkey?: boolean;
  /** An icon button, for the phone top bar. */
  compact?: boolean;
}) {
  const shortcut = useSyncExternalStore(
    noop,
    () => (isMac() ? '⌘K' : 'Ctrl K'),
    () => 'Ctrl K',
  );
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const { start } = useConversationMutations(org.id, csrfToken);
  const { project } = useActiveProject(org.id);
  const [open, setOpen] = useState(false);
  const allowed = can('agent.run.create');

  useEffect(() => {
    if (!allowed || !hotkey) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [allowed, hotkey]);

  if (!allowed) return null;
  return (
    <DialogShell
      open={open}
      onOpenChange={setOpen}
      trigger={
        compact ? (
          <button
            type="button"
            className={cn('rounded-md p-1.5 text-fg-2 hover:bg-surface-2 hover:text-fg', className)}
          >
            <Sparkles aria-hidden className="size-4 text-brand" />
            <span className="sr-only">Ask shipLua</span>
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              'group flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-fg-2 hairline transition-colors hover:bg-surface-2 hover:text-fg',
              className,
            )}
          >
            <Sparkles aria-hidden className="size-4 text-brand" />
            <span className="flex-1 text-left">Ask shipLua</span>
            <Kbd>{shortcut}</Kbd>
          </button>
        )
      }
      size="md"
      title="Ask shipLua"
      description={`${project ? `About ${project.name}. ` : 'About the whole studio. '}The answer opens in the AI workspace.`}
    >
      <div className="mt-4">
        <Composer
          id="quick-ask"
          autoFocus
          busy={start.isPending}
          placeholder="What should we work on next?"
          attach
          onSend={(text, docIds) =>
            start.mutate(
              {
                text,
                ...(project ? { projectId: project.id } : {}),
                ...(docIds.length ? { docIds } : {}),
              },
              {
                onSuccess: ({ conversation }) => {
                  setOpen(false);
                  onStarted?.();
                  router.push(href(`/ai?c=${conversation.id}`));
                },
              },
            )
          }
        />
        <FormError
          message={
            start.error
              ? start.error instanceof ApiError
                ? start.error.body.message
                : 'That did not work. Try again.'
              : null
          }
        />
      </div>
    </DialogShell>
  );
}
