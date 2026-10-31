'use client';

import {
  FEEDBACK_RETENTION_CHOICES,
  type GameFeedbackItemDto,
  type GameFeedbackStatusDto,
} from '@luaflow/contracts';
import { Archive, Check, Inbox, Loader2, RotateCcw, Star, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Select } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import {
  SUBMIT_FEEDBACK_SNIPPET,
  fetchOlderFeedback,
  useDeleteFeedback,
  useGameFeedback,
  useSetFeedbackRetention,
  useSetFeedbackStatus,
} from '@/lib/game-feedback';

const STATUS_TABS: { value: GameFeedbackStatusDto; label: string }[] = [
  { value: 'NEW', label: 'New' },
  { value: 'REVIEWED', label: 'Reviewed' },
  { value: 'ARCHIVED', label: 'Archived' },
];

/**
 * What players wrote in the game's own feedback UI, sent through the SDK. Triage moves a note
 * between New, Reviewed and Archived; everything is deleted after the retention period.
 */
export function GameFeedbackInbox({ projectId }: { projectId: string }) {
  const { org } = useOrg();
  const [status, setStatus] = useState<GameFeedbackStatusDto>('NEW');
  const [category, setCategory] = useState<string | null>(null);
  const [older, setOlder] = useState<GameFeedbackItemDto[]>([]);
  const [olderHasMore, setOlderHasMore] = useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const feedback = useGameFeedback(org.id, projectId, status, category);

  const reset = () => {
    setOlder([]);
    setOlderHasMore(null);
  };

  return (
    <QueryState query={feedback} loading={<LoadingState />} permission="view feedback">
      {(data) => {
        const items = [
          ...data.items,
          ...older.filter((o) => !data.items.some((i) => i.id === o.id)),
        ];
        const hasMore = olderHasMore ?? data.hasMore;
        const total = data.counts.NEW + data.counts.REVIEWED + data.counts.ARCHIVED;
        const showMore = async () => {
          const last = items[items.length - 1];
          if (!last) return;
          setLoadingMore(true);
          try {
            const page = await fetchOlderFeedback(org.id, projectId, status, category, last.id);
            setOlder((current) => [...current, ...page.items]);
            setOlderHasMore(page.hasMore);
          } finally {
            setLoadingMore(false);
          }
        };
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedTabs
                label="Feedback status"
                tabs={STATUS_TABS.map((tab) => ({ ...tab, count: data.counts[tab.value] }))}
                value={status}
                onChange={(value) => {
                  setStatus(value);
                  setCategory(null);
                  reset();
                }}
              />
              <div className="flex flex-wrap items-center gap-3 text-xs text-fg-3">
                {data.averageRating !== null ? (
                  <span className="inline-flex items-center gap-1">
                    <Star className="size-3.5 fill-current text-accent" aria-hidden />
                    {data.averageRating.toFixed(1)} average, last 30 days
                  </span>
                ) : null}
                <RetentionPicker projectId={projectId} days={data.retentionDays} />
              </div>
            </div>
            {data.categories.length > 1 || category ? (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
                <CategoryChip
                  active={category === null}
                  onClick={() => (setCategory(null), reset())}
                >
                  All
                </CategoryChip>
                {data.categories.map((c) => (
                  <CategoryChip
                    key={c.category}
                    active={category === c.category}
                    onClick={() => (setCategory(c.category), reset())}
                  >
                    {c.category} <span className="text-fg-3 tabular-nums">{c.count}</span>
                  </CategoryChip>
                ))}
              </div>
            ) : null}
            <Panel bodyClassName="p-0">
              {items.length === 0 ? (
                total === 0 ? (
                  <NoFeedbackYet />
                ) : (
                  <EmptyState icon={Inbox} title="Nothing here" className="m-4">
                    {status === 'NEW'
                      ? 'You are all caught up.'
                      : `No ${status === 'REVIEWED' ? 'reviewed' : 'archived'} feedback${category ? ` in ${category}` : ''}.`}
                  </EmptyState>
                )
              ) : (
                <ul className="divide-y divide-line">
                  {items.map((item) => (
                    <FeedbackRow
                      key={item.id}
                      projectId={projectId}
                      item={item}
                      onMoved={() => setOlder((current) => current.filter((o) => o.id !== item.id))}
                    />
                  ))}
                </ul>
              )}
              {hasMore ? (
                <div className="border-t border-line px-4 py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={loadingMore}
                    onClick={() => void showMore()}
                  >
                    {loadingMore ? <Loader2 className="animate-spin" aria-hidden /> : null}
                    Show older
                  </Button>
                </div>
              ) : null}
            </Panel>
            <p className="text-xs text-fg-3">
              Players show as a short code, never their Roblox name or id. Names of players in the
              server are replaced with &lt;player&gt; before the note is sent. Feedback is deleted{' '}
              {data.retentionDays} days after it arrives.
            </p>
          </div>
        );
      }}
    </QueryState>
  );
}

function CategoryChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs hairline',
        active ? 'bg-surface-3 text-fg' : 'bg-bg-subtle text-fg-2 hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}

function Rating({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={cn('size-3', n <= value ? 'fill-current text-accent' : 'text-fg-4')}
        />
      ))}
    </span>
  );
}

function FeedbackRow({
  projectId,
  item,
  onMoved,
}: {
  projectId: string;
  item: GameFeedbackItemDto;
  onMoved: () => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const setStatus = useSetFeedbackStatus(org.id, projectId, csrfToken);
  const remove = useDeleteFeedback(org.id, projectId, csrfToken);
  const busy = setStatus.isPending || remove.isPending;
  const move = (status: GameFeedbackStatusDto) =>
    setStatus.mutate({ id: item.id, status }, { onSuccess: onMoved });
  const extra = Object.entries(item.properties ?? {}).filter(([key]) => key !== 'server');
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words whitespace-pre-line text-fg">{item.body}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-2xs text-fg-3">
          <Tag>{item.category}</Tag>
          {item.rating !== null ? <Rating value={item.rating} /> : null}
          {item.environment === 'TEST' ? <Tag className="text-status-warn">Test</Tag> : null}
          <span title={`Player ${item.player}`} className="font-mono">
            {item.player}
          </span>
          {item.build ? <span>build {item.build}</span> : null}
          {item.platform && item.platform !== 'unknown' ? <span>{item.platform}</span> : null}
          {item.country ? <span>{item.country}</span> : null}
          {extra.map(([key, value]) => (
            <span key={key}>
              {key}: {String(value)}
            </span>
          ))}
          <time dateTime={item.receivedAt} title={formatDateTime(item.receivedAt)}>
            {timeAgo(item.receivedAt)}
          </time>
        </p>
      </div>
      {can('feedback.write') ? (
        <div className="flex shrink-0 gap-1">
          {item.status === 'NEW' ? (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => move('REVIEWED')}>
              <Check aria-hidden />
              Mark reviewed
            </Button>
          ) : (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => move('NEW')}>
              <RotateCcw aria-hidden />
              Back to new
            </Button>
          )}
          {item.status !== 'ARCHIVED' ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label="Archive"
              disabled={busy}
              onClick={() => move('ARCHIVED')}
            >
              <Archive aria-hidden />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            aria-label="Delete now"
            disabled={busy}
            onClick={() => remove.mutate(item.id, { onSuccess: onMoved })}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function RetentionPicker({ projectId, days }: { projectId: string; days: number }) {
  const { org, csrfToken, can } = useOrg();
  const save = useSetFeedbackRetention(org.id, projectId, csrfToken);
  if (!can('analytics.sdk.manage')) return <span>Kept for {days} days</span>;
  return (
    <label className="inline-flex items-center gap-2">
      <span>Keep for</span>
      <Select
        value={String(days)}
        disabled={save.isPending}
        onChange={(event) => save.mutate(Number(event.target.value))}
        className="w-28"
        aria-label="How long feedback is kept"
      >
        {FEEDBACK_RETENTION_CHOICES.map((choice) => (
          <option key={choice} value={choice}>
            {choice} days
          </option>
        ))}
      </Select>
    </label>
  );
}

function NoFeedbackYet() {
  return (
    <div className="space-y-3 p-4">
      <EmptyState icon={Inbox} title="No feedback from your game yet">
        Build a feedback form in your game, then send what players write with shipLua SDK 0.2 or
        later. Notes show up here within a minute.
      </EmptyState>
      <CopyBlock value={SUBMIT_FEEDBACK_SNIPPET} label="Copy the server code" />
    </div>
  );
}
