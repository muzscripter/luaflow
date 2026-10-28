'use client';

import { draftFunnel, type FunnelDefinition, type FunnelDraftDto } from '@luaflow/contracts';
import { Sparkles } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Textarea } from '@/components/ui/field';

/**
 * Drafts a funnel and the Luau that tracks it from a description. The draft is rules in the
 * browser (no model, no place file). The prompt and the draft_funnel MCP tool hand the same
 * work to Claude Code, Codex, Cursor, or a CLI.
 */
export function FunnelAssistant({
  projectId,
  onApply,
}: {
  projectId: string;
  onApply: (definition: FunnelDefinition) => void;
}) {
  const id = useId();
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<FunnelDraftDto | null>(null);

  function run() {
    const text = description.trim();
    if (text.length < 8) {
      setError('Describe the funnel in a sentence.');
      setDraft(null);
      return;
    }
    setError(null);
    setDraft(draftFunnel(text, projectId));
  }

  const mcpCommand = draft ? `draft_funnel\n${JSON.stringify(draft.mcp.arguments, null, 2)}` : '';

  return (
    <section className="rounded-lg bg-surface hairline shadow-panel" aria-label="Funnel assistant">
      <header className="border-b border-line px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Sparkles aria-hidden className="size-3.5 text-brand" />
          Funnel assistant
        </h2>
        <p className="mt-0.5 text-xs text-fg-3">
          Describe the funnel or the moments you want to track. ShipLua drafts the funnel and the
          Luau that sends those events, plus a prompt for Claude Code, Codex, Cursor, or a CLI.
        </p>
      </header>
      <div className="space-y-3 px-4 py-3">
        <label htmlFor={id} className="text-xs font-medium text-fg-2">
          What should this funnel measure?
        </label>
        <Textarea
          id={id}
          value={description}
          maxLength={2000}
          placeholder="Players start the tutorial, finish it, open the shop, then buy something, within a day."
          onChange={(event) => setDescription(event.target.value)}
        />
        {error ? (
          <p className="text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="button" variant="secondary" onClick={run}>
          Draft funnel and SDK code
        </Button>
        {draft ? (
          <div className="space-y-3 border-t border-line pt-3">
            <p className="text-sm text-fg-2">{draft.summary}</p>
            <p className="text-xs text-fg-3">
              Drafted from your description. ShipLua did not call a model and did not read the
              place. Apply it here, or hand the prompt to your coding agent to place the calls.
            </p>
            <Button type="button" variant="primary" onClick={() => onApply(draft.definition)}>
              Use these steps
            </Button>
            <div>
              <p className="mb-1 text-xs font-medium text-fg-2">Luau</p>
              <CopyBlock value={draft.luau} label="Luau" />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium text-fg-2">Task prompt</p>
              <CopyBlock value={draft.handoffPrompt} label="task prompt" />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium text-fg-2">
                MCP tool <span className="font-mono">draft_funnel</span>
                <span className="font-normal text-fg-3">
                  {' '}
                  — or the prompt <span className="font-mono">instrument_funnel</span>
                </span>
              </p>
              <CopyBlock value={mcpCommand} label="MCP command" />
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
