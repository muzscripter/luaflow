'use client';

import type { AgentTeamDto, ConversationMessageDto, TeamAgentDto } from '@luaflow/contracts';
import { PinToHome } from '@/components/home/pin-toggle';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { chartSlots, AnswerMarkdown } from '@/components/ai/answer-markdown';
import { Message } from '@/components/ai/message';
import { PromptInput } from '@/components/ai/prompt-input';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Skeleton, StatusDot } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { useConversation, useConversationMutations } from '@/lib/conversations';
import { AgentAvatar } from './agent-avatar';
import { agentStatus } from './agent-status';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** One Agent's chat: the member's messages on the right, the Agent's replies, and messages
 * other Agents sent it under a quiet "Message sent from" label. */
export function AgentChatPane({
  agent,
  team,
  conversationId,
  onClose,
  onOpenAgent,
}: {
  agent: TeamAgentDto;
  team: AgentTeamDto;
  conversationId: string | null;
  onClose: (() => void) | null;
  onOpenAgent: (agentId: string) => void;
}) {
  const { org, csrfToken } = useOrg();
  const toast = useToast();
  const chat = useConversation(org.id, conversationId ?? undefined);
  const { send } = useConversationMutations(org.id, csrfToken);
  const end = useRef<HTMLDivElement>(null);
  const status = agentStatus(
    { ...agent, working: agent.working || Boolean(chat.data?.answering) },
    team.stopped,
  );
  const messages = chat.data?.messages ?? [];
  const known = new Set(team.agents.map((item) => item.id));

  // Another Agent can write into this chat while it sits idle: refetch when the team list says
  // the chat changed (it started working, or a newer line arrived).
  const refetch = chat.refetch;
  const changedAt = agent.preview?.at;
  useEffect(() => {
    if (conversationId) void refetch();
  }, [conversationId, agent.working, changedAt, refetch]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, chat.data?.answering]);

  const blocked = team.stopped
    ? 'Agents are stopped. Turn them back on to chat.'
    : !agent.enabled
      ? `${agent.name} is paused.`
      : !team.canChat
        ? 'Your role can read these chats but not start answers.'
        : null;

  return (
    <section
      aria-label={`Chat with ${agent.name}`}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <header className="flex items-center gap-2 border-b border-line px-3 py-2">
        <AgentAvatar
          id={agent.id}
          name={agent.name}
          size="sm"
          paused={!agent.enabled || team.stopped !== null}
        />
        <h2 className="truncate text-sm font-medium text-fg">{agent.name}</h2>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-fg-2">
          <StatusDot tone={status.tone} pulse={status.pulse} />
          {status.label}
        </span>
        <span className="flex-1" />
        <PinToHome pin={{ kind: 'agent', agentId: agent.id }} label={agent.name} />
        {onClose ? (
          <Button size="icon" variant="ghost" aria-label={`Close ${agent.name}`} onClick={onClose}>
            <X aria-hidden />
          </Button>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {conversationId && chat.isPending ? (
          <Skeleton className="h-24" />
        ) : messages.length === 0 ? (
          <div className="mx-auto max-w-sm py-10 text-center">
            <AgentAvatar id={agent.id} name={agent.name} size="lg" className="mb-3" />
            <p className="text-sm text-fg">{agent.name}</p>
            <p className="mt-1 text-xs text-fg-2">
              {agent.role ?? 'Ask it anything about your studio.'}
            </p>
            {agent.kind === 'COORDINATOR' ? (
              <p className="mt-3 text-xs text-fg-3">
                Give it a goal. It can message the other Agents and tell you who is on what.
              </p>
            ) : null}
          </div>
        ) : (
          messages.map((message) => (
            <ChatMessage
              key={message.id}
              message={message}
              agent={agent}
              onOpenAgent={(id) => (known.has(id) ? onOpenAgent(id) : undefined)}
            />
          ))
        )}
        {chat.data?.answering ? (
          <p className="flex items-center gap-2 text-xs text-fg-2">
            <StatusDot tone="ok" pulse /> {agent.name} is working…
          </p>
        ) : null}
        <div ref={end} />
      </div>

      <div className="border-t border-line p-2">
        {blocked ? (
          <p className="px-1 py-2 text-xs text-fg-2">{blocked}</p>
        ) : (
          <PromptInput
            id={`agent-message-${agent.id}`}
            rows={1}
            hint={false}
            placeholder={`Message ${agent.name}`}
            busy={send.isPending || Boolean(chat.data?.answering)}
            disabled={!conversationId}
            onSend={(text) => {
              if (!conversationId) return;
              send.mutate(
                { id: conversationId, text },
                { onError: (error) => toast.fromError(error, 'Could not send that.') },
              );
            }}
          />
        )}
      </div>
    </section>
  );
}

function ChatMessage({
  message,
  agent,
  onOpenAgent,
}: {
  message: ConversationMessageDto;
  agent: TeamAgentDto;
  onOpenAgent: (agentId: string) => void;
}) {
  if (message.role === 'USER' && message.sender) {
    const sender = message.sender;
    return (
      <div className="border-l-2 border-line-strong pl-3">
        <p className="mb-1 text-xs text-fg-3">
          Message sent from{' '}
          {sender.agentId ? (
            <button
              type="button"
              className="text-fg-2 underline-offset-4 hover:text-fg hover:underline"
              onClick={() => onOpenAgent(sender.agentId!)}
            >
              {sender.name}
            </button>
          ) : (
            <span className="text-fg-2">{sender.name}</span>
          )}{' '}
          · {time(message.createdAt)}
        </p>
        <div className="flex gap-2">
          {sender.agentId ? <AgentAvatar id={sender.agentId} name={sender.name} size="sm" /> : null}
          <p className="min-w-0 flex-1 text-sm whitespace-pre-wrap text-fg">{message.text}</p>
        </div>
      </div>
    );
  }
  if (message.role === 'USER') {
    return (
      <div>
        <Message from="user">
          <p className="whitespace-pre-wrap">{message.text}</p>
        </Message>
        <p className="mt-1 text-right text-[11px] text-fg-3">You · {time(message.createdAt)}</p>
        {message.run?.status === 'FAILED' && message.run.errorMessage ? (
          <p className="mt-1 text-right text-xs text-danger">{message.run.errorMessage}</p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex gap-2">
      <AgentAvatar id={agent.id} name={agent.name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="mb-0.5 text-xs text-fg-2">
          <span className="font-medium text-fg">{agent.name}</span>{' '}
          <span className="font-mono text-fg-3">{time(message.createdAt)}</span>
        </p>
        <div className="text-sm text-fg">
          <AnswerMarkdown
            text={message.text}
            sources={message.run?.sources ?? null}
            charts={chartSlots(message.run)}
          />
        </div>
      </div>
    </div>
  );
}
