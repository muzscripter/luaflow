'use client';

import {
  Bookmark,
  BookmarkCheck,
  Check,
  GitCompareArrows,
  ListPlus,
  MoreHorizontal,
} from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useOrg } from '@/components/app/org-context';
import { useToast } from '@/components/ui/toaster';
import { errorText } from '@/components/analytics/dialog';
import { cn } from '@/lib/cn';
import { COMPARE_MAX, useCompareSet } from '@/lib/market-compare';
import { useMarketWatch, useSavedGames, useSavedIds } from '@/lib/market';

/**
 * Save or unsave a game in one click; the menu beside it adds the game to a named list or to
 * the comparison. Used on every game card and on the game page.
 */
export function SaveButton({
  universeId,
  name,
  variant = 'overlay',
}: {
  universeId: string;
  name: string;
  variant?: 'overlay' | 'button';
}) {
  const { org, csrfToken } = useOrg();
  const ids = useSavedIds(org.id);
  const watch = useMarketWatch(org.id, csrfToken);
  const toast = useToast();
  const saved = ids.data?.ids.includes(universeId) ?? false;
  const toggle = () =>
    watch.mutate(saved ? { kind: 'unsave', universeId } : { kind: 'save', universeId }, {
      onSuccess: () => toast({ title: saved ? 'Removed from saved games' : `Saved ${name}` }),
      onError: (e) => toast({ title: 'Could not save', description: errorText(e) }),
    });
  const Icon = saved ? BookmarkCheck : Bookmark;
  if (variant === 'button') {
    return (
      <div className="inline-flex">
        <button
          type="button"
          onClick={toggle}
          disabled={watch.isPending}
          aria-pressed={saved}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-l-md px-3 text-sm font-medium hairline transition-colors disabled:opacity-60',
            saved ? 'bg-brand/15 text-brand' : 'bg-surface-2 text-fg hover:bg-surface-3',
          )}
        >
          <Icon className="size-4" aria-hidden />
          {saved ? 'Saved' : 'Save'}
        </button>
        <GameMenu
          universeId={universeId}
          name={name}
          className="h-8 rounded-l-none rounded-r-md border-l-0"
        />
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center gap-1 [@media(hover:none)]:hidden">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggle();
          }}
          disabled={watch.isPending}
          aria-pressed={saved}
          aria-label={saved ? `Unsave ${name}` : `Save ${name}`}
          title={saved ? 'Saved' : 'Save'}
          className={cn(
            'inline-flex size-7 items-center justify-center rounded-full backdrop-blur transition-colors disabled:opacity-60',
            saved ? 'bg-brand text-white' : 'bg-black/55 text-white hover:bg-black/75',
          )}
        >
          <Icon className="size-3.5" aria-hidden />
        </button>
        <CompareToggle universeId={universeId} name={name} />
        <GameMenu
          universeId={universeId}
          name={name}
          className="size-7 justify-center rounded-full bg-black/55 px-0 text-white backdrop-blur hover:bg-black/75"
        />
      </div>
      <GameMenu
        universeId={universeId}
        name={name}
        icon={MoreHorizontal}
        saveItem={{ saved, pending: watch.isPending, toggle }}
        className="size-8 justify-center rounded-full bg-black/55 px-0 text-white backdrop-blur hover:bg-black/75 [@media(hover:hover)]:hidden"
      />
    </>
  );
}

/** One-click compare on every card; the tray at the bottom then opens the comparison. */
function CompareToggle({ universeId, name }: { universeId: string; name: string }) {
  const compare = useCompareSet();
  const toast = useToast();
  const on = compare.has(universeId);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!on && compare.ids.length >= COMPARE_MAX) {
          toast({ title: `Compare up to ${COMPARE_MAX} games`, description: 'Remove one first.' });
          return;
        }
        compare.toggle(universeId);
      }}
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from compare` : `Add ${name} to compare`}
      title={on ? 'In compare' : 'Compare'}
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-full backdrop-blur transition-colors',
        on ? 'bg-brand text-white' : 'bg-black/55 text-white hover:bg-black/75',
      )}
    >
      <GitCompareArrows className="size-3.5" aria-hidden />
    </button>
  );
}

function GameMenu({
  universeId,
  name,
  className,
  icon: TriggerIcon = ListPlus,
  saveItem,
}: {
  universeId: string;
  name: string;
  className?: string;
  icon?: typeof ListPlus;
  /** Touch cards fold Save into the menu, since the hover buttons are not shown. */
  saveItem?: { saved: boolean; pending: boolean; toggle: () => void };
}) {
  const { org, csrfToken } = useOrg();
  const saved = useSavedGames(org.id);
  const watch = useMarketWatch(org.id, csrfToken);
  const compare = useCompareSet();
  const toast = useToast();
  const lists = saved.data?.lists ?? [];
  const inLists = new Set(
    saved.data?.saved.find((s) => s.game.universeId === universeId)?.listIds ?? [],
  );
  const inCompare = compare.has(universeId);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={`More actions for ${name}`}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'inline-flex items-center px-2 text-fg-2 hairline transition-colors hover:bg-surface-3',
          className,
        )}
      >
        <TriggerIcon className="size-3.5" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          onClick={(e) => e.stopPropagation()}
          className="z-50 w-60 rounded-md bg-surface-2 p-1 text-sm shadow-pop hairline"
        >
          {saveItem ? (
            <DropdownMenu.Item
              disabled={saveItem.pending}
              onSelect={saveItem.toggle}
              className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-surface-3"
            >
              {saveItem.saved ? (
                <BookmarkCheck className="size-3.5 text-brand" aria-hidden />
              ) : (
                <Bookmark className="size-3.5 text-fg-3" aria-hidden />
              )}
              {saveItem.saved ? 'Unsave' : 'Save'}
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Item
            onSelect={() => {
              if (!inCompare && compare.ids.length >= COMPARE_MAX) {
                toast({
                  title: `Compare up to ${COMPARE_MAX} games`,
                  description: 'Remove one first.',
                });
                return;
              }
              compare.toggle(universeId);
            }}
            className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-surface-3"
          >
            <GitCompareArrows className="size-3.5 text-fg-3" aria-hidden />
            {inCompare ? 'Remove from compare' : 'Add to compare'}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Label className="px-2 py-1 text-2xs text-fg-3">
            Add to list
          </DropdownMenu.Label>
          {lists.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-fg-3">
              No lists yet. Make one on the Saved page.
            </p>
          ) : (
            lists.map((l) => {
              const has = inLists.has(l.id);
              return (
                <DropdownMenu.Item
                  key={l.id}
                  onSelect={() =>
                    watch.mutate(
                      has
                        ? { kind: 'remove-from-list', listId: l.id, universeId }
                        : { kind: 'add-to-list', listId: l.id, universeId },
                      {
                        onError: (e) =>
                          toast({ title: 'Could not update list', description: errorText(e) }),
                      },
                    )
                  }
                  className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 outline-none data-[highlighted]:bg-surface-3"
                >
                  <Check className={cn('size-3.5', has ? 'text-brand' : 'opacity-0')} aria-hidden />
                  <span className="truncate">{l.name}</span>
                </DropdownMenu.Item>
              );
            })
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
