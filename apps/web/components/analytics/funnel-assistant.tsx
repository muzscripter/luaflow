'use client';

import type { FunnelDefinition } from '@luaflow/contracts';
import { Loader2, Sparkles } from 'lucide-react';
import { useId, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Field, Textarea } from '@/components/ui/field';
import { useFunnelAssist } from '@/lib/analytics';

/**
 * Describes a funnel and gets a definition plus Luau. Applying the steps only fills the builder.
 * Nothing is written to a live place.
 */
export function FunnelAssistantPanel({
  projectId,
  onApply,
}: {
  projectId: string;
  onApply: (definition: FunnelDefinition) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const id = useId();
  const assist = useFunnelAssist(org.id, projectId, csrfToken);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  if (!can('assistant.run')) return null;

  function draft() {
    const text = description.trim();
    if (text.length < 8) {
      setError('Describe the funnel in a sentence.');
      return;
    }
    setError(null);
    setApplied(false);
    assist.mutate(text);
  }

  const result = assist.data;
  return (
    <section
      className="rounded-lg bg-surface p-4 hairline shadow-panel"
      aria-label="Funnel assistant"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-medium">Draft with AI</h2>
        {result?.isMock ? <DemoDataBadge label="Demo draft" /> : null}
      </div>
      <p className="mt-1 max-w-2xl text-xs leading-5 text-fg-3">
        Describe the funnel or the events you want. ShipLua returns steps and Luau you can paste,
        plus a prompt for your coding agent. It does not change the live game.
      </p>
      <div className="mt-3 space-y-3">
        <Field
          label="What should the funnel measure?"
          htmlFor={`${id}-description`}
          error={error ?? undefined}
        >
          <Textarea
            id={`${id}-description`}
            value={description}
            maxLength={2000}
            rows={3}
            placeholder="Tutorial start, then tutorial complete, then the shop opens"
            className="font-sans text-sm"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-description-error` : undefined}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Button
          variant="brand"
          onClick={draft}
          disabled={assist.isPending}
          aria-busy={assist.isPending}
        >
          {assist.isPending ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Sparkles aria-hidden />
          )}
          {assist.isPending ? 'Drafting…' : 'Draft funnel'}
        </Button>
      </div>
      <div className="mt-3" aria-live="polite">
        {assist.isPending ? <LoadingState label="Drafting a funnel…" className="px-0" /> : null}
        {assist.isError ? (
          <ErrorState title="The draft could not be created">{assist.error.message}</ErrorState>
        ) : null}
        {result && !assist.isPending && !assist.isError ? (
          <div className="space-y-3">
            <p role="status" className="text-sm text-fg-2">
              Draft ready. Review it before you use it. Nothing was added to the game.
            </p>
            <p className="text-sm text-fg">{result.summary}</p>
            {result.notes.length > 0 ? (
              <ul className="space-y-1 text-xs text-fg-3">
                {result.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onApply(result.definition);
                  setApplied(true);
                }}
              >
                Use these steps
              </Button>
              {applied ? (
                <span role="status" className="text-xs text-ok">
                  Steps are in the builder. Run the funnel to count players.
                </span>
              ) : null}
            </div>
            <div>
              <h3 className="mb-1.5 text-xs font-medium text-fg-2">Luau to paste</h3>
              <CopyBlock value={result.luau} label="Luau" />
            </div>
            <div>
              <h3 className="mb-1.5 text-xs font-medium text-fg-2">
                Hand off to your coding agent
              </h3>
              <p className="mb-1.5 text-xs text-fg-3">
                Copy this into Claude Code, Codex or Cursor. It uses the ShipLua MCP prompt{' '}
                <span className="font-mono">{result.mcpPrompt}</span>. The agent shows a diff and
                does not publish unless you say so.
              </p>
              <CopyBlock value={result.agentPrompt} label="agent prompt" />
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
