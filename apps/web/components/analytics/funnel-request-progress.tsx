'use client';

import type { WorkSessionDto } from '@luaflow/contracts';
import { Check, Circle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { StatusDot } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { requestStage } from '@/lib/funnel-request';

/** What to tell the tool; any tool that reads the shipLua work log finds the request with it. */
export const PICK_UP_PHRASE = 'Do my shipLua requests';
const NOTES_SHOWN = 4;

/**
 * Live progress of a funnel request sent to the person's AI tool: who has it, the steps it
 * ticked off and its latest notes. Notes are the tool's own words, shown as plain text.
 */
export function FunnelRequestProgress({
  session,
  pluginOnly,
  cancelling,
  cancelFailed,
  onCancel,
  onClear,
}: {
  session: WorkSessionDto;
  /** Only the Studio plugin is running, and it does not read requests yet. */
  pluginOnly: boolean;
  cancelling: boolean;
  /** The last cancel did not go through. */
  cancelFailed: boolean;
  onCancel: () => void;
  onClear: () => void;
}) {
  const stage = requestStage(session);
  const status = {
    waiting: 'Sent. Waiting for your AI tool to pick it up.',
    working: `${session.source} is working on it.`,
    done: `Done. ${session.source} finished the setup.`,
    stopped: 'Stopped.',
  }[stage];
  const notes = session.notes.slice(-NOTES_SHOWN).reverse();

  return (
    <div className="space-y-3 rounded-lg bg-bg-subtle p-3.5 hairline" aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-medium text-fg">
        <StatusDot
          tone={stage === 'done' ? 'ok' : 'idle'}
          pulse={stage === 'waiting' || stage === 'working'}
        />
        <span className="min-w-0 break-words">{status}</span>
      </p>
      {session.goal ? <p className="text-xs break-words text-fg-3">{session.goal}</p> : null}
      {stage === 'waiting' ? (
        <div className="space-y-1.5 text-xs text-fg-2">
          {pluginOnly ? (
            <p>
              The Studio plugin can’t take requests yet. In Studio, open shipLua › Grow › Funnels,
              or start the shipLua CLI or your AI tool and say:
            </p>
          ) : (
            <p>
              In your AI tool or <code className="font-mono text-fg">shiplua chat</code>, say:
            </p>
          )}
          <CopyBlock value={PICK_UP_PHRASE} label="What to say" />
        </div>
      ) : null}
      <ol className="space-y-1.5 text-xs">
        {session.remaining.map((item) => (
          <li
            key={item.id}
            className={cn('flex gap-2', item.done ? 'text-fg-3 line-through' : 'text-fg-2')}
          >
            {item.done ? (
              <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ok" />
            ) : (
              <Circle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
            )}
            <span className="min-w-0 break-words">
              <span className="sr-only">{item.done ? 'Done: ' : 'To do: '}</span>
              {item.text}
            </span>
          </li>
        ))}
      </ol>
      {notes.length > 0 ? (
        <ul className="space-y-1 border-t border-line pt-2.5 text-xs">
          {notes.map((note) => (
            <li key={`${note.at}${note.text}`} className="flex gap-2">
              <span className="shrink-0 text-fg-3 tabular-nums">{timeAgo(note.at)}</span>
              <span className="min-w-0 break-words text-fg-2">{note.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {cancelFailed ? (
        <p className="text-xs text-danger" role="alert">
          Could not cancel the request.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {stage === 'waiting' || stage === 'working' ? (
          <Button type="button" size="sm" variant="ghost" disabled={cancelling} onClick={onCancel}>
            {cancelFailed ? 'Retry' : 'Cancel request'}
          </Button>
        ) : (
          <Button type="button" size="sm" variant="secondary" onClick={onClear}>
            New request
          </Button>
        )}
      </div>
    </div>
  );
}
