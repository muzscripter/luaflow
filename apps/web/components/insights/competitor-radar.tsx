'use client';

import { Radar, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useAskBrain } from '@/components/ai/use-ask-brain';
import { useOrg } from '@/components/app/org-context';
import { useExperience } from '@/components/experience/experience-context';
import { DashCard, DeltaBadge } from '@/components/dash';
import { GameImage } from '@/components/market/bits';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { competitorRadar, radarPrompt } from '@/lib/competitor-radar';
import { formatCompact } from '@/lib/format';
import { useMarketIntel } from '@/lib/market';

/**
 * Similar games (from Market) that grew this week, and what visibly changed on their public
 * Roblox pages. Facts from stored readings only; "Ask what to learn" hands the guessing to Brain,
 * which is told to keep it apart from what was measured.
 */
export function CompetitorRadar() {
  const { href } = useOrg();
  const { project } = useExperience();
  const ask = useAskBrain();
  const universeId = project.robloxUniverseId;
  const intel = useMarketIntel(universeId ?? '');
  if (!universeId) return null;

  const notTracked = intel.error instanceof ApiError && intel.error.status === 404;
  const locked = intel.data?.locked?.unlock ?? null;
  const rows = intel.data ? competitorRadar(intel.data.similar, universeId, Date.now()) : [];

  const note = (text: string, action?: React.ReactNode) => (
    <div className="space-y-2">
      <p className="text-[13px] text-fg-2">{text}</p>
      {action}
    </div>
  );

  return (
    <DashCard
      title={
        <span className="flex items-center gap-2">
          <Radar aria-hidden className="size-3.5 text-brand" />
          Competitor radar
          {intel.data?.isDemo ? <DemoDataBadge /> : null}
        </span>
      }
      description="Similar games that grew this week, and what changed on their public pages."
      actions={
        rows.length > 0 && ask ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => ask(radarPrompt(project.name, rows))}
          >
            <Sparkles aria-hidden className="size-3.5" />
            Ask what to learn
          </Button>
        ) : null
      }
    >
      {intel.isPending ? (
        <p className="text-[13px] text-fg-3">Reading Market…</p>
      ) : notTracked ? (
        note(
          'Market is not recording this game yet. Start recording on the Live pulse and similar games show up here within a day.',
        )
      ) : intel.isError ? (
        note('shipLua could not load Market data. It tries again shortly.')
      ) : locked ? (
        note(
          locked.body,
          locked.cta.href === 'billing' ? (
            <Button asChild size="sm" variant="secondary">
              <Link href={href('/billing')}>{locked.cta.label}</Link>
            </Button>
          ) : undefined,
        )
      ) : intel.data?.similarSource === 'none' ? (
        note(
          'Market has no similar games for this one yet. They appear once Roblox lists related games or more of its genre is tracked.',
        )
      ) : rows.length === 0 ? (
        note(
          'None of the similar games grew 10% or more this week. Quiet weeks are useful too: nothing to copy.',
        )
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((row) => (
            <li key={row.universeId} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
              <GameImage game={row} wide={false} className="size-9 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                  <Link
                    href={href(`/market/${row.universeId}`)}
                    className="truncate font-medium text-fg hover:underline"
                  >
                    {row.name}
                  </Link>
                  <DeltaBadge value={row.change7} better="higher" digits={0} period="last week" />
                  {row.playing !== null ? (
                    <span className="text-2xs text-fg-3 tabular-nums">
                      {formatCompact(row.playing)} playing
                    </span>
                  ) : null}
                </p>
                {row.changed.length > 0 ? (
                  <ul className="mt-0.5 space-y-0.5 text-xs text-fg-2">
                    {row.changed.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-0.5 text-xs text-fg-3">
                    No visible change on its page. Growth may come from ads or Roblox’s Home.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}
