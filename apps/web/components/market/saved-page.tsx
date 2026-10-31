'use client';

import type { MarketSavedGameDto, MarketSavedResponse } from '@luaflow/contracts';
import {
  Bell,
  BellOff,
  Bookmark,
  GitCompareArrows,
  Pencil,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { errorText } from '@/components/analytics/dialog';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Spark } from '@/components/dash/spark';
import { ToggleGroup } from '@/components/dash/toggle-group';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { COMPARE_MAX, useCompareSet } from '@/lib/market-compare';
import { useMarketWatch, useSavedGames } from '@/lib/market';
import { GameImage, Growth, MomentumChip, formatDay, num } from './bits';
import { MarketShell } from './shell';
import { useConfirm } from '@/components/ui/confirm-dialog';

type Tab = 'games' | 'lists' | 'alerts';
type Sort = 'saved' | 'since' | 'playing' | 'week';

/** Saved games, named lists, notes and alerts: one member's own watchlist in this studio. */
export function SavedPage() {
  const { org } = useOrg();
  const saved = useSavedGames(org.id);
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const tab: Tab =
    params.get('tab') === 'lists' ? 'lists' : params.get('tab') === 'alerts' ? 'alerts' : 'games';
  const setTab = (t: Tab) => {
    const next = new URLSearchParams(params.toString());
    if (t === 'games') next.delete('tab');
    else next.set('tab', t);
    router.replace(`${href('/market/saved')}?${next.toString()}`, { scroll: false });
  };
  const unread = saved.data?.unread ?? 0;
  return (
    <MarketShell
      title="Tracked games"
      description="Any public Roblox game you add is tracked here and snapshotting starts at once. Only you can see your list, notes and alerts."
      filters={
        <ToggleGroup
          label="Tracked sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'games', label: `Games${saved.data ? ` ${saved.data.saved.length}` : ''}` },
            { value: 'lists', label: `Lists${saved.data ? ` ${saved.data.lists.length}` : ''}` },
            { value: 'alerts', label: `Alerts${unread ? ` ${unread} new` : ''}` },
          ]}
        />
      }
    >
      <QueryState
        query={saved}
        loading={<div className="h-64 animate-pulse rounded-xl bg-surface hairline" />}
      >
        {(data) =>
          tab === 'lists' ? (
            <Lists data={data} />
          ) : tab === 'alerts' ? (
            <Alerts data={data} />
          ) : (
            <Games data={data} />
          )
        }
      </QueryState>
    </MarketShell>
  );
}

function Games({ data }: { data: MarketSavedResponse }) {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const compare = useCompareSet();
  const [sort, setSort] = useState<Sort>('saved');
  const listId = params.get('list');
  if (data.saved.length === 0) {
    return (
      <EmptyState
        icon={Bookmark}
        title="No tracked games yet"
        action={
          <Button asChild size="sm" variant="primary">
            <Link href={href('/market')}>Discover games</Link>
          </Button>
        }
      >
        Paste a roblox.com link on Discover, or press the bookmark on any card. shipLua starts
        snapshotting immediately and keeps the numbers from that moment.
      </EmptyState>
    );
  }
  const shown = data.saved
    .filter((s) => !listId || s.listIds.includes(listId))
    .sort((a, b) => {
      const by = (s: MarketSavedGameDto) =>
        sort === 'since'
          ? (s.changeSinceSave ?? -Infinity)
          : sort === 'playing'
            ? (s.game.playing ?? -1)
            : sort === 'week'
              ? (s.game.change7 ?? -Infinity)
              : Date.parse(s.savedAt);
      return by(b) - by(a);
    });
  const rising = data.saved.filter((s) => (s.changeSinceSave ?? 0) > 0.1).length;
  const falling = data.saved.filter((s) => (s.changeSinceSave ?? 0) < -0.1).length;
  const setList = (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set('list', id);
    else next.delete('list');
    router.replace(`${href('/market/saved')}?${next.toString()}`, { scroll: false });
  };
  return (
    <div className="space-y-4 pb-16">
      <div className="grid gap-3 sm:grid-cols-3">
        <Summary label="Following" value={String(data.saved.length)} />
        <Summary
          label="Up 10%+ since saved"
          value={String(rising)}
          icon={<TrendingUp className="size-4 text-ok" aria-hidden />}
        />
        <Summary
          label="Down 10%+ since saved"
          value={String(falling)}
          icon={<TrendingDown className="size-4 text-danger" aria-hidden />}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[{ id: null, name: 'All' }, ...data.lists].map((l) => (
            <button
              key={l.id ?? 'all'}
              type="button"
              aria-pressed={listId === l.id}
              onClick={() => setList(l.id)}
              className={cn(
                'h-7 rounded-full px-3 text-xs hairline transition-colors',
                listId === l.id ? 'bg-fg text-bg' : 'bg-surface text-fg-2 hover:text-fg',
              )}
            >
              {l.name}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Select
            aria-label="Sort saved games"
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="h-7 w-auto text-xs"
          >
            <option value="saved">Recently saved</option>
            <option value="since">Change since saved</option>
            <option value="week">Growth this week</option>
            <option value="playing">Players now</option>
          </Select>
          <Button
            size="sm"
            variant="outline"
            disabled={shown.length < 2}
            onClick={() => {
              const ids = shown.slice(0, COMPARE_MAX).map((s) => s.game.universeId);
              compare.set(ids);
              router.push(`${href('/market/compare')}?ids=${ids.join(',')}`);
            }}
          >
            <GitCompareArrows aria-hidden /> Compare top {Math.min(COMPARE_MAX, shown.length)}
          </Button>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-fg-3">
          This list is empty. Add games from any card&apos;s menu.
        </p>
      ) : (
        <ul className="space-y-2">
          {shown.map((s) => (
            <SavedRow key={s.game.universeId} s={s} lists={data.lists} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Summary({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-surface p-3 hairline">
      <div>
        <p className="text-xs text-fg-3">{label}</p>
        <p className="font-mono text-lg tabular-nums">{value}</p>
      </div>
      {icon}
    </div>
  );
}

function SavedRow({ s, lists }: { s: MarketSavedGameDto; lists: MarketSavedResponse['lists'] }) {
  const { org, csrfToken, href } = useOrg();
  const watch = useMarketWatch(org.id, csrfToken);
  const toast = useToast();
  const [note, setNote] = useState(s.note ?? '');
  const [editing, setEditing] = useState(false);
  useEffect(() => setNote(s.note ?? ''), [s.note]);
  const g = s.game;
  const onError = (e: Error) => toast({ title: 'Could not update', description: errorText(e) });
  const saveNote = () => {
    setEditing(false);
    if ((s.note ?? '') !== note.trim()) {
      watch.mutate(
        { kind: 'update', universeId: g.universeId, note: note.trim() || null },
        { onError },
      );
    }
  };
  const savedIndex = s.daily.findIndex((d) => d.day >= s.savedAt.slice(0, 10));
  return (
    <li className="rounded-xl bg-surface p-3 hairline">
      <div className="grid items-center gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-3">
          <GameImage game={g} className="aspect-video w-28 shrink-0 rounded-lg" />
          <div className="min-w-0">
            <Link
              href={href(`/market/${g.universeId}`)}
              className="block truncate text-sm font-medium hover:underline"
            >
              {g.name}
            </Link>
            <p className="truncate text-xs text-fg-3">
              {[g.creatorName, g.subgenre ?? g.genre].filter(Boolean).join(' · ')}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <MomentumChip momentum={g.momentum} />
              {s.listIds.map((id) => {
                const l = lists.find((x) => x.id === id);
                return l ? (
                  <span
                    key={id}
                    className="inline-flex h-5 items-center rounded-full bg-surface-2 px-2 text-2xs text-fg-2 hairline"
                  >
                    {l.name}
                  </span>
                ) : null;
              })}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="min-w-0">
            <p className="text-2xs text-fg-3">Since saved {formatDay(s.savedAt)}</p>
            <p className="text-lg">
              <Growth value={s.changeSinceSave} />
            </p>
            <p className="text-2xs text-fg-3">
              {num(s.avg7AtSave ?? s.playingAtSave)} → {num(g.avg7 ?? g.playing)} players
            </p>
          </div>
          <div className="min-w-0 flex-1">
            <Spark
              values={s.daily.map((d) => d.avg)}
              tentativeFrom={undefined}
              width={160}
              height={40}
              className="w-full"
            />
            <p className="text-2xs text-fg-3">
              {s.daily.length > 1
                ? savedIndex > 0
                  ? `${s.daily.length - savedIndex} ${s.daily.length - savedIndex === 1 ? 'day' : 'days'} since saved`
                  : `${s.daily.length} days`
                : 'History building'}
              {g.peakPlaying !== null ? ` · peak read ${num(g.peakPlaying)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-pressed={s.alerts}
            title={s.alerts ? 'Alerts on' : 'Alerts off'}
            aria-label={s.alerts ? `Turn off alerts for ${g.name}` : `Turn on alerts for ${g.name}`}
            onClick={() =>
              watch.mutate(
                { kind: 'update', universeId: g.universeId, alerts: !s.alerts },
                { onError },
              )
            }
          >
            {s.alerts ? <Bell className="text-brand" aria-hidden /> : <BellOff aria-hidden />}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Edit note for ${g.name}`}
            onClick={() => setEditing(true)}
          >
            <Pencil aria-hidden />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Unsave ${g.name}`}
            onClick={() => watch.mutate({ kind: 'unsave', universeId: g.universeId }, { onError })}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>
      {editing ? (
        <div className="mt-3">
          <Textarea
            autoFocus
            value={note}
            maxLength={2000}
            rows={3}
            onChange={(e) => setNote(e.target.value)}
            onBlur={saveNote}
            placeholder="What to study in this game, what you noticed, what to try"
            aria-label={`Note for ${g.name}`}
          />
          <p className="mt-1 text-2xs text-fg-3">Saved when you click away.</p>
        </div>
      ) : s.note ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 block w-full rounded-md bg-bg-subtle px-3 py-2 text-left text-xs whitespace-pre-wrap text-fg-2 hover:text-fg"
        >
          {s.note}
        </button>
      ) : null}
    </li>
  );
}

function Lists({ data }: { data: MarketSavedResponse }) {
  const confirm = useConfirm();
  const { org, csrfToken, href } = useOrg();
  const watch = useMarketWatch(org.id, csrfToken);
  const toast = useToast();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const create = (e: FormEvent) => {
    e.preventDefault();
    watch.mutate(
      { kind: 'create-list', name: name.trim() },
      {
        onSuccess: () => setName(''),
        onError: (err) => toast({ title: 'Could not create list', description: errorText(err) }),
      },
    );
  };
  return (
    <div className="max-w-2xl space-y-4 pb-16">
      <form onSubmit={create} className="flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="New list, e.g. Competitors or Tycoon ideas"
          aria-label="New list name"
        />
        <Button type="submit" variant="primary" disabled={!name.trim() || watch.isPending}>
          <Plus aria-hidden /> Create
        </Button>
      </form>
      {data.lists.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-fg-3">
          No lists yet. Lists group saved games, for example competitors, genre research or ideas.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl bg-surface hairline">
          {data.lists.map((l) => (
            <li
              key={l.id}
              className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0"
            >
              {renaming?.id === l.id ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    watch.mutate(
                      { kind: 'rename-list', listId: l.id, name: renaming.name.trim() },
                      {
                        onSuccess: () => setRenaming(null),
                        onError: (err) =>
                          toast({ title: 'Could not rename', description: errorText(err) }),
                      },
                    );
                  }}
                >
                  <Input
                    autoFocus
                    value={renaming.name}
                    maxLength={80}
                    onChange={(e) => setRenaming({ id: l.id, name: e.target.value })}
                    aria-label="List name"
                    className="h-7"
                  />
                  <Button size="sm" type="submit">
                    Save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <Link
                    href={`${href('/market/saved')}?list=${l.id}`}
                    className="min-w-0 flex-1 truncate text-sm font-medium hover:underline"
                  >
                    {l.name}
                  </Link>
                  <span className="text-xs text-fg-3">
                    {l.games} {l.games === 1 ? 'game' : 'games'}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Rename ${l.name}`}
                    onClick={() => setRenaming({ id: l.id, name: l.name })}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${l.name}`}
                    onClick={() => {
                      void confirm({
                        title: `Delete the list “${l.name}”?`,
                        description: 'Its games stay saved.',
                        confirmLabel: 'Delete',
                        tone: 'danger',
                      }).then((ok) => {
                        if (ok) watch.mutate({ kind: 'delete-list', listId: l.id });
                      });
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Alerts({ data }: { data: MarketSavedResponse }) {
  const { org, csrfToken, href } = useOrg();
  const watch = useMarketWatch(org.id, csrfToken);
  return (
    <div className="max-w-3xl space-y-4 pb-16">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-fg-2">
          Checked hourly for saved games with alerts on: a 50%+ jump or 40%+ drop in a day, a new
          highest reading, and passing 1K, 10K or 100K average players.
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={data.unread === 0 || watch.isPending}
          onClick={() => watch.mutate({ kind: 'read-alerts' })}
        >
          Mark all read
        </Button>
      </div>
      {data.alerts.length === 0 ? (
        <EmptyState icon={Bell} title="No alerts yet">
          Alerts appear here when a saved game moves sharply. Turn alerts on or off per game with
          the bell on the Games tab.
        </EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-xl bg-surface hairline">
          {data.alerts.map((a) => (
            <li
              key={a.id}
              className={cn(
                'flex items-start gap-3 border-b border-line px-3 py-3 last:border-b-0',
                !a.read && 'bg-brand/5',
              )}
            >
              <span
                className={cn(
                  'mt-1 size-2 shrink-0 rounded-full',
                  a.kind === 'drop'
                    ? 'bg-danger'
                    : a.kind === 'spike' || a.kind === 'peak'
                      ? 'bg-ok'
                      : 'bg-brand',
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <Link href={href(`/market/${a.universeId}`)} className="text-sm hover:underline">
                  {a.message}
                </Link>
                <p className="text-2xs text-fg-3">
                  {timeAgo(a.createdAt)}
                  {!a.read ? ' · new' : ''}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
