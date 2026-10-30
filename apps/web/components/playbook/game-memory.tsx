'use client';

import type { GameMemoryDto, GameMemoryKindDto } from '@luaflow/contracts';
import { Check, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useGameMemory, useGameMemoryMutations } from '@/lib/game-memory';

const KINDS: { value: GameMemoryKindDto; label: string }[] = [
  { value: 'DECISION', label: 'Decision' },
  { value: 'TRIED', label: 'Tried' },
  { value: 'AVOID', label: 'Avoid' },
  { value: 'FACT', label: 'Fact' },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label])) as Record<
  GameMemoryKindDto,
  string
>;

/**
 * What the AI keeps about this game between conversations. The AI only suggests; a member
 * keeps or removes each suggestion, and can add their own.
 */
export function GameMemoryPanel({ projectId }: { projectId: string }) {
  const { org, csrfToken, can } = useOrg();
  const toast = useToast();
  const memory = useGameMemory(org.id, projectId);
  const { add, update, remove } = useGameMemoryMutations(org.id, projectId, csrfToken);
  const [kind, setKind] = useState<GameMemoryKindDto>('DECISION');
  const [text, setText] = useState('');
  const canEdit = can('project.notes');
  const fail = (title: string) => (error: Error) =>
    toast({
      title,
      description: error instanceof ApiError ? error.body.message : 'Try again.',
    });
  const items = memory.data?.items ?? [];
  const suggested = items.filter((item) => item.status === 'SUGGESTED');

  return (
    <div id="memory">
      <Panel
        title="What the AI remembers"
        description="Decisions, things you tried and things to avoid. The AI reads these in every conversation about this game, so it stops repeating advice."
      >
        {items.length === 0 ? (
          <p className="text-sm text-fg-3">
            Nothing yet. When you tell the AI a decision or how something went, it suggests
            remembering it here.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {[...suggested, ...items.filter((item) => item.status === 'KEPT')].map((item) => (
              <MemoryRow
                key={item.id}
                item={item}
                canEdit={canEdit}
                busy={update.isPending || remove.isPending}
                onKeep={() =>
                  update.mutate(
                    { id: item.id, status: 'KEPT' },
                    { onError: fail('It was not kept') },
                  )
                }
                onRemove={() => remove.mutate(item.id, { onError: fail('It was not removed') })}
              />
            ))}
          </ul>
        )}
        {canEdit ? (
          <form
            className="mt-4 flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim().length < 3) return;
              add.mutate(
                { kind, text: text.trim() },
                { onSuccess: () => setText(''), onError: fail('It was not saved') },
              );
            }}
          >
            <Select
              aria-label="Kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as GameMemoryKindDto)}
              className="sm:w-36"
            >
              {KINDS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Input
              aria-label="What to remember"
              placeholder="For example: we tried a 99 Robux starter pack in May; it sold poorly"
              value={text}
              maxLength={300}
              onChange={(event) => setText(event.target.value)}
              className="min-w-0 flex-1"
            />
            <Button type="submit" size="sm" disabled={add.isPending || text.trim().length < 3}>
              Remember
            </Button>
          </form>
        ) : null}
      </Panel>
    </div>
  );
}

function MemoryRow({
  item,
  canEdit,
  busy,
  onKeep,
  onRemove,
}: {
  item: GameMemoryDto;
  canEdit: boolean;
  busy: boolean;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const suggested = item.status === 'SUGGESTED';
  return (
    <li className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex min-w-0 items-start gap-2">
        <Tag className={cn('shrink-0', item.kind === 'AVOID' && 'text-status-warn')}>
          {KIND_LABEL[item.kind]}
        </Tag>
        <span className="min-w-0 text-sm text-fg-2">
          {item.text}
          {suggested ? (
            <span className="ml-2 inline-flex items-center gap-1 text-xs text-fg-3">
              <Sparkles aria-hidden className="size-3" />
              Suggested by the AI
            </span>
          ) : null}
        </span>
      </span>
      {canEdit ? (
        <span className="flex shrink-0 gap-1">
          {suggested ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={onKeep}>
              <Check aria-hidden />
              Keep
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy} onClick={onRemove}>
            <X aria-hidden />
            {suggested ? 'Dismiss' : 'Forget'}
          </Button>
        </span>
      ) : null}
    </li>
  );
}
