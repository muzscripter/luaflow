'use client';

import { Globe, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { errorText } from '@/components/analytics/dialog';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { isRobloxLink, useRobloxSearch, useTrackMarketGame } from '@/lib/market';
import { GameCard, GameCardSkeleton } from './game-card';

/**
 * Opens a pasted Roblox game link: Market tracks it, reads it once and shows its page. Returns
 * a handler that says whether the text was a link, so search boxes can fall back to searching.
 */
export function useOpenRobloxLink() {
  const { href, org, csrfToken } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const track = useTrackMarketGame(org.id, csrfToken);
  const open = (text: string, onOpened?: (universeId: string) => void) => {
    if (!isRobloxLink(text)) return false;
    toast({ title: 'Loading that game from Roblox…' });
    track.mutate(text.trim(), {
      onSuccess: ({ universeId }) => {
        toast({
          title: 'Added to Tracked games',
          description: 'Public stats are in; richer growth fills in as readings build.',
        });
        if (onOpened) onOpened(universeId);
        else router.push(href(`/market/${universeId}`));
      },
      onError: (e) => toast({ title: 'Could not open that link', description: errorText(e) }),
    });
    return true;
  };
  return { open, pending: track.isPending };
}

/**
 * Games from Roblox's own search for a word, below the tracked results. Runs by itself when the
 * tracked set has few matches, otherwise on request, since each search calls Roblox.
 */
export function RobloxResults({
  q,
  auto,
  exclude = [],
}: {
  q: string;
  auto: boolean;
  /** Games already listed above, left out here. */
  exclude?: readonly string[];
}) {
  const [asked, setAsked] = useState<string | null>(null);
  const enabled = auto || asked === q;
  const search = useRobloxSearch(q, enabled);
  if (q.trim().length < 2) return null;
  const games = (search.data?.games ?? []).filter((g) => !exclude.includes(g.universeId));
  if (!enabled) {
    return (
      <div className="flex justify-center">
        <Button size="sm" variant="outline" onClick={() => setAsked(q)}>
          <Globe className="size-3.5" aria-hidden /> Search all of Roblox for “{q}”
        </Button>
      </div>
    );
  }
  return (
    <section aria-labelledby="roblox-results" className="space-y-3">
      <div>
        <h2 id="roblox-results" className="flex items-center gap-1.5 text-sm font-semibold">
          <Globe className="size-4 text-brand" aria-hidden /> From Roblox search
          {search.isFetching ? (
            <Loader2 className="size-3.5 animate-spin text-fg-3" aria-label="Searching" />
          ) : null}
        </h2>
        <p className="text-xs text-fg-3">
          What Roblox&apos;s own search returns for “{q}”. These games are now tracked: numbers are
          read now, and growth fills in as readings build up.
        </p>
      </div>
      {search.isPending ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <GameCardSkeleton key={i} />
          ))}
        </div>
      ) : search.isError ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-5 text-center text-xs text-fg-3">
          {errorText(search.error)}
        </p>
      ) : games.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-5 text-center text-xs text-fg-3">
          {search.data.games.length === 0
            ? `Roblox has no public games for “${q}”.`
            : 'Roblox’s results for this search are all listed above.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4">
          {games.map((g) => (
            <GameCard key={g.universeId} game={g} />
          ))}
        </div>
      )}
    </section>
  );
}
