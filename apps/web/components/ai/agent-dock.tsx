'use client';

import { Maximize2, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AnswerDocs, AnswerText, SourceList } from '@/components/ai/answer';
import { ConversationScroller } from '@/components/ai/conversation';
import { Message } from '@/components/ai/message';
import { ModelSelector } from '@/components/ai/model-selector';
import { PromptInput } from '@/components/ai/prompt-input';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { useShellLayout } from '@/components/app/shell-layout';
import { Hint } from '@/components/app/sidebar';
import { LogoMark } from '@/components/brand';
import { LiveSteps, useStarters } from '@/components/ops/conversations';
import { DraftList } from '@/components/work/task-drafts';
import { useActiveProject } from '@/lib/active-project';
import { ApiError } from '@/lib/api';
import {
  displayTitle,
  useAiModels,
  useConversation,
  useConversationMutations,
} from '@/lib/conversations';

/*
 * The agent beside every page, after Linear's agent panel: a conversation about the experience in
 * focus that sits next to the page instead of over it. The shell opens it from the top bar (⌘J)
 * and sets its width; it expands into the AI workspace with the same conversation.
 */

const KEY = 'lf:agent-dock';

/** Starting points that work in any studio, shown with the studio's own suggestions. */
const STARTERS = [
  'What should we work on next?',
  'Plan our next update',
  'Help me organize this experience',
];

/** Whether the panel can show here: not on the AI workspace itself, and only when AI is on. */

const headerButton =
  'rounded-md p-1.5 text-fg-3 hover:bg-surface-2 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
export function useAgentPanelAvailable(): boolean {
  const { org, can } = useOrg();
  const pathname = usePathname();
  const models = useAiModels(org.id);
  const onAiPage = /^\/app\/[^/]+\/ai$/.test(pathname);
  return !onAiPage && can('agent.run.create') && models.data?.provider !== 'off';
}

export function AgentPanel({ onClose }: { onClose: () => void }) {
  const { org, csrfToken, href } = useOrg();
  const { takeAgentPrompt, agentPrompt } = useShellLayout();
  const models = useAiModels(org.id);
  const { project } = useActiveProject(org.id);
  const { start, send } = useConversationMutations(org.id, csrfToken);
  const studio = useStarters();
  const [id, setId] = useState<string | undefined>(undefined);
  const [model, setModel] = useState<string | null>(null);
  const conversation = useConversation(org.id, id);

  // Remembers the open chat in this tab, so moving between pages keeps it.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as {
        id?: string;
      } | null;
      if (saved?.id) setId(saved.id);
    } catch {
      // non-essential
    }
  }, []);
  useEffect(() => {
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify({ id }));
    } catch {
      // non-essential
    }
  }, [id]);

  const begin = (text: string, docIds: string[] = []) =>
    start.mutate(
      {
        text,
        ...(project ? { projectId: project.id } : {}),
        ...(model ? { model } : {}),
        ...(docIds.length ? { docIds } : {}),
      },
      { onSuccess: ({ conversation: started }) => setId(started.id) },
    );
  // A question typed in the command palette starts a new chat here.
  useEffect(() => {
    if (agentPrompt === null) return;
    const text = takeAgentPrompt();
    if (text) begin(text);
  }, [agentPrompt]);

  const data = conversation.data;
  const live = (data?.messages ?? []).filter((message) => !message.rewound);
  const pending = data?.answering
    ? [...live].reverse().find((message) => message.role === 'USER')
    : undefined;
  const error = start.error ?? send.error;
  const starters = (
    project
      ? [
          ...studio.map((starter) => ({
            text: starter.text,
            prompt: starter.prompt ?? starter.text,
          })),
          ...STARTERS.filter((text) => !studio.some((s) => s.text === text)).map((text) => ({
            text,
            prompt: text,
          })),
        ]
      : studio.map((starter) => ({ text: starter.text, prompt: starter.prompt ?? starter.text }))
  ).slice(0, 3);

  return (
    <section aria-label="Agent chat" className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center gap-1 border-b border-line pr-1.5 pl-3.5">
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">
          {data ? displayTitle(data, data.messages[0]?.text) : 'New chat'}
        </h2>
        {id ? (
          <Hint label="New chat" side="bottom">
            <button type="button" onClick={() => setId(undefined)} className={headerButton}>
              <Plus aria-hidden className="size-3.5" />
              <span className="sr-only">New chat</span>
            </button>
          </Hint>
        ) : null}
        <Hint label="Open in the AI workspace" side="bottom">
          <Link href={href(id ? `/ai?c=${id}` : '/ai')} onClick={onClose} className={headerButton}>
            <Maximize2 aria-hidden className="size-3.5" />
            <span className="sr-only">Open in the AI workspace</span>
          </Link>
        </Hint>
        <Hint label="Close the agent" shortcut="⌘J" side="bottom">
          <button type="button" onClick={onClose} className={headerButton}>
            <X aria-hidden className="size-3.5" />
            <span className="sr-only">Close the agent</span>
          </button>
        </Hint>
      </header>

      {id ? (
        <ConversationScroller
          follow={`${live.length}:${pending?.run?.steps.length ?? 0}:${data?.answering}`}
          className="px-3.5 py-4"
        >
          <div className="space-y-4">
            {live.map((message) =>
              message.role === 'USER' ? (
                <Message key={message.id} from="user">
                  <p className="whitespace-pre-wrap">{message.text}</p>
                </Message>
              ) : (
                <Message key={message.id} from="assistant">
                  <AnswerText text={message.text} sources={message.run?.sources ?? null} />
                  <AnswerDocs docs={message.docs} />
                  <SourceList sources={message.run?.sources ?? null} />
                  {message.drafts.length > 0 ? (
                    <div className="mt-3">
                      <DraftList
                        items={message.drafts}
                        onChanged={() => void conversation.refetch()}
                      />
                    </div>
                  ) : null}
                </Message>
              ),
            )}
            {pending ? <LiveSteps message={pending} /> : null}
          </div>
        </ConversationScroller>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-6 h-40 opacity-40 [mask-image:radial-gradient(ellipse_at_center,#000_20%,transparent_70%)]"
            style={{
              backgroundImage: 'radial-gradient(var(--color-line-strong) 1px, transparent 1px)',
              backgroundSize: '14px 14px',
            }}
          />
          <LogoMark className="relative size-7" />
          <div className="relative">
            <p className="text-sm font-medium text-fg">Ask ShipLua</p>
            <p className="mt-1 text-xs text-fg-3">
              {project ? `About ${project.name}. ` : `About ${org.name}. `}
              It reads your studio as you and only proposes changes.
            </p>
          </div>
          <div className="relative flex flex-wrap justify-center gap-2">
            {starters.map(({ text, prompt }) => (
              <button
                key={text}
                type="button"
                disabled={start.isPending}
                onClick={() => begin(prompt)}
                className="h-8 rounded-full bg-surface-2 px-3 text-xs text-fg-2 hairline transition-colors hover:bg-surface-3 hover:text-fg disabled:opacity-50"
              >
                {text}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="shrink-0 space-y-1.5 p-2.5 pt-0">
        <FormError
          message={
            error ? (error instanceof ApiError ? error.body.message : 'That did not work.') : null
          }
        />
        <PromptInput
          id="agent-dock-message"
          rows={1}
          busy={start.isPending || send.isPending}
          disabled={data?.answering}
          placeholder={
            data?.answering ? 'Waiting for the answer…' : 'Ask anything, or ask for a plan…'
          }
          onSend={(text, docIds) => (id ? send.mutate({ id, text, docIds }) : begin(text, docIds))}
          hint={false}
          attach
          footer={
            id ? null : (
              <ModelSelector
                models={models.data?.models ?? []}
                value={model}
                onChange={setModel}
                disabled={start.isPending}
              />
            )
          }
        />
      </div>
    </section>
  );
}
