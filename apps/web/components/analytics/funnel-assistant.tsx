'use client';

import { draftFunnel, type FunnelDefinition, type FunnelDraftDto } from '@luaflow/contracts';
import { Send, Sparkles } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useMediaQuery } from '@/components/dash/use-media-query';
import { Button } from '@/components/ui/button';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { CopyBlock } from '@/components/ui/copy-field';
import { Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';
import { isPluginOnly, useOnlineTools } from '@/lib/ai-connection';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  assistantFoldedByDefault,
  useCancelRequest,
  useRememberedRequest,
  useSendFunnelRequest,
  useWorkSession,
} from '@/lib/funnel-request';
import { ConnectAiCard } from './connect-ai-card';
import { ManualCode } from './funnel-placement';
import { FunnelRequestProgress } from './funnel-request-progress';

/**
 * Hands a funnel to the person's own AI tool. With one running (shipLua CLI, an MCP tool, the
 * Studio plugin) the description goes to it as a request in their work log; the tool reads the
 * game, places the TrackFunnelStep calls after the person approves each edit, saves the funnel and
 * reports progress here. With none running it asks to connect one. The rule-based draft (no model,
 * no place file) stays behind "Show manual code".
 */
export function FunnelAssistant({
  projectId,
  savedFunnels,
  onApply,
}: {
  projectId: string;
  /** How many funnels the game has saved; null while they load. */
  savedFunnels: number | null;
  onApply: (definition: FunnelDefinition) => void;
}) {
  const id = useId();
  const { org, csrfToken, can } = useOrg();
  const { pending, online } = useOnlineTools(org.id, projectId);
  const [requestId, rememberRequest, requestReady] = useRememberedRequest(
    `lf:funnel-request:${org.id}:${projectId}`,
  );
  const request = useWorkSession(org.id, requestId);
  const send = useSendFunnelRequest(org.id, csrfToken);
  const cancel = useCancelRequest(org.id, csrfToken);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<FunnelDraftDto | null>(null);
  // Phones only: the task prompt is behind a toggle. From sm up it is always shown.
  const [promptOpen, setPromptOpen] = useState(false);

  const narrow = useMediaQuery('(max-width: 40rem)');

  const isOnline = online.plugin !== null || online.tools.length > 0;
  const pluginOnly = isPluginOnly(online);
  const canSend = can('task.write');
  // A request this browser remembers but can no longer read (archived away, signed in as someone
  // else) is simply forgotten.
  const lost = request.error instanceof ApiError && request.error.status === 404;
  const session = lost ? null : (request.data ?? null);
  // Reading it failed for another reason: say so and offer a retry rather than the form.
  const loadFailed = request.isError && !lost && !session;
  useEffect(() => {
    // Forget once, when it goes missing.
    if (lost) rememberRequest(null);
  }, [lost, rememberRequest]);

  function text(): string | null {
    const value = description.trim();
    if (value.length < 8) {
      setError('Describe the funnel in a sentence.');
      return null;
    }
    setError(null);
    return value;
  }

  function sendRequest() {
    const value = text();
    if (!value) return;
    send.mutate(
      { projectId, description: value },
      {
        onSuccess: (sent) => rememberRequest(sent.id),
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : 'Could not send it. Try again.'),
      },
    );
  }

  function manualDraft() {
    const value = text();
    setDraft(value ? draftFunnel(value, projectId) : null);
  }

  const toolNames = [
    ...online.tools.map((tool) => tool.label),
    ...(online.plugin ? [`Studio plugin (${online.plugin.label})`] : []),
  ];

  return (
    <CollapsiblePanel
      foldKey={`lf:panel-folded:${org.id}:${projectId}:funnel-assistant`}
      defaultFolded={assistantFoldedByDefault(narrow, savedFunnels ?? 0)}
      title={
        <span className="inline-flex items-center gap-2">
          <Sparkles aria-hidden className="size-3.5 text-fg-3" />
          Funnel assistant
        </span>
      }
      description="Describe the moments to track. Your AI tool reads your game and adds the tracking calls after you approve each edit."
      bodyClassName="space-y-3 px-4 py-3"
    >
      {!requestReady || (requestId && request.isPending) ? (
        <Skeleton className="h-24 w-full" />
      ) : loadFailed ? (
        <div className="space-y-2">
          <p className="text-xs text-danger" role="alert">
            Could not load your sent request.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={request.isFetching}
              onClick={() => void request.refetch()}
            >
              Retry
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => rememberRequest(null)}>
              New request
            </Button>
          </div>
        </div>
      ) : session ? (
        <FunnelRequestProgress
          session={session}
          pluginOnly={pluginOnly}
          cancelling={cancel.isPending}
          cancelFailed={cancel.isError}
          onCancel={() => cancel.mutate(session.id)}
          onClear={() => rememberRequest(null)}
        />
      ) : (
        <>
          <label htmlFor={id} className="text-xs font-medium text-fg-2">
            What should this funnel measure?
          </label>
          <Textarea
            id={id}
            value={description}
            maxLength={1500}
            placeholder="Players start the tutorial, finish it, open the shop, then buy something, within a day."
            onChange={(event) => setDescription(event.target.value)}
          />
          {error ? (
            <p className="text-xs text-danger" role="alert">
              {error}
            </p>
          ) : null}
          {pending ? (
            <Skeleton className="h-9 w-48" />
          ) : isOnline ? (
            <div className="space-y-1.5">
              <p className="text-xs text-fg-3">
                Online now: <span className="text-fg-2">{toolNames.join(', ')}</span>
              </p>
              <Button
                type="button"
                variant="secondary"
                disabled={!canSend || pluginOnly || send.isPending}
                aria-describedby={pluginOnly ? `${id}-plugin-only` : undefined}
                onClick={sendRequest}
              >
                <Send aria-hidden />
                {send.isPending ? 'Sending…' : 'Send to my AI tool'}
              </Button>
              {pluginOnly ? (
                <p id={`${id}-plugin-only`} className="text-xs text-fg-3">
                  Only the Studio plugin is online, which can’t take requests yet. Start the shiplua
                  CLI or your AI tool to send.
                </p>
              ) : null}
              {!canSend ? (
                <p className="text-xs text-fg-3">Your role can’t send work to AI tools.</p>
              ) : null}
            </div>
          ) : (
            <ConnectAiCard title="Connect your AI tool to draft this">
              None of your AI tools is running right now. Start one and this page can send it the
              funnel.
            </ConnectAiCard>
          )}
          <ManualCode>
            <p className="text-fg-3">
              A template from your description, drafted in the browser. It does not read your game.
            </p>
            <Button type="button" size="sm" variant="secondary" onClick={manualDraft}>
              Draft template code
            </Button>
            {draft ? (
              <>
                <p className="text-fg-2">{draft.summary}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onApply(draft.definition)}
                >
                  Use these steps
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="sm:hidden"
                  aria-expanded={promptOpen}
                  aria-controls={`${id}-prompt`}
                  onClick={() => setPromptOpen((open) => !open)}
                >
                  {promptOpen ? 'Hide prompt' : 'Show prompt'}
                </Button>
                <div
                  id={`${id}-prompt`}
                  className={cn('space-y-2', !promptOpen && 'hidden sm:block')}
                >
                  <p className="text-fg-3">
                    Paste this task into Claude Code, Codex or Cursor. It uses the shipLua MCP
                    tools.
                  </p>
                  <CopyBlock value={draft.handoffPrompt} label="task prompt" />
                </div>
                {draft.luau ? <CopyBlock value={draft.luau} label="Luau" /> : null}
              </>
            ) : null}
          </ManualCode>
        </>
      )}
    </CollapsiblePanel>
  );
}
