'use client';

import type { DocDto } from '@luaflow/contracts';
import { ListChecks, Loader2, MessageSquare, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { useConversationMutations } from '@/lib/conversations';
import { STATUS_LABEL } from '@/lib/work';

const PLAN_PROMPT =
  'Plan the work in the attached doc as tasks: split it into steps, suggest who should own each one, and draft it as a plan I can accept.';

/** Where a doc came from and what carries it out: the conversation, the update or event, and its tasks. */
export function DocLinks({ doc }: { doc: DocDto }) {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const { start } = useConversationMutations(org.id, csrfToken);

  function planTasks() {
    start.mutate(
      {
        text: PLAN_PROMPT,
        docIds: [doc.id],
        ...(doc.project ? { projectId: doc.project.id } : {}),
        ...(doc.release ? { releaseId: doc.release.id } : {}),
        ...(doc.event ? { eventId: doc.event.id } : {}),
      },
      {
        onSuccess: ({ conversation }) => router.push(href(`/ai?c=${conversation.id}`)),
        onError: () =>
          toast({ title: 'Could not start planning', description: 'Try again in a moment.' }),
      },
    );
  }

  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-fg-3">
        {doc.fromAi ? (
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5" aria-hidden />
            Written by AI
            {doc.conversation ? (
              <>
                {' · from '}
                <Link
                  className="text-fg-2 underline-offset-2 hover:underline"
                  href={href(`/ai?c=${doc.conversation.id}`)}
                >
                  {doc.conversation.title ?? 'the conversation'}
                </Link>
              </>
            ) : null}
          </span>
        ) : null}
        {doc.release ? (
          <span>
            Update{' '}
            <Link
              className="text-fg-2 underline-offset-2 hover:underline"
              href={href(`/updates/${doc.release.id}`)}
            >
              {doc.release.name}
            </Link>
          </span>
        ) : null}
        {doc.event ? (
          <span>
            LiveOps event{' '}
            <Link
              className="text-fg-2 underline-offset-2 hover:underline"
              href={href(`/liveops/${doc.event.id}`)}
            >
              {doc.event.name}
            </Link>
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
            <ListChecks className="size-4 text-fg-3" aria-hidden />
            Tasks from this doc
          </p>
          {doc.tasks.length === 0 ? (
            <p className="text-xs text-fg-3">No tasks carry this doc out yet.</p>
          ) : (
            <ul className="space-y-1">
              {doc.tasks.map((task) => (
                <li key={task.id} className="flex items-center gap-2 text-sm">
                  <Link
                    className="truncate text-fg-2 hover:text-fg"
                    href={href(`/tasks?task=${task.number}`)}
                  >
                    <span className="text-fg-3">#{task.number}</span> {task.title}
                  </Link>
                  <Tag>{STATUS_LABEL[task.status as keyof typeof STATUS_LABEL] ?? task.status}</Tag>
                </li>
              ))}
            </ul>
          )}
        </div>
        {can('task.write') ? (
          <Button type="button" size="sm" onClick={planTasks} disabled={start.isPending}>
            {start.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <MessageSquare aria-hidden />
            )}
            Plan tasks with AI
          </Button>
        ) : null}
      </div>
    </Panel>
  );
}
