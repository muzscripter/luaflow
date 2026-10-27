'use client';

import type { MarketProfileDto, MarketSocialLink } from '@luaflow/contracts';
import { ExternalLink, Info, Users } from 'lucide-react';
import { formatDay, num } from './bits';

const LINK_LABEL: Record<MarketSocialLink['kind'], string> = {
  discord: 'Discord',
  x: 'X',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  twitch: 'Twitch',
  guilded: 'Guilded',
  instagram: 'Instagram',
};

function OutLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer nofollow"
      className="inline-flex h-7 items-center gap-1.5 rounded-md bg-surface-2 px-2.5 text-xs font-medium hairline transition-colors hover:bg-surface-3"
    >
      {children}
      <ExternalLink className="size-3 text-fg-3" aria-hidden />
    </a>
  );
}

/** Where to reach the team behind a game: its group, Roblox page and any public socials. */
export function ContactCard({ profile }: { profile: MarketProfileDto }) {
  return (
    <section className="rounded-xl bg-surface p-4 hairline">
      <h2 className="mb-1 text-sm font-medium">Contact the team</h2>
      <p className="mb-3 text-2xs text-fg-3">
        Roblox keeps each game&apos;s social-link list behind sign-in, so we show links written in
        its public description or its group&apos;s. The game and group pages on Roblox list the
        rest.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {profile.links.map((l) => (
          <OutLink key={l.url} href={l.url}>
            {LINK_LABEL[l.kind]}
            <span className="font-normal text-fg-3">{l.from === 'group' ? 'group' : 'game'}</span>
          </OutLink>
        ))}
        {profile.communityUrl ? (
          <OutLink href={profile.communityUrl}>
            <Users className="size-3.5 text-fg-3" aria-hidden />
            {profile.communityMembers !== null
              ? `Group · ${num(profile.communityMembers)} members`
              : 'Creator profile'}
          </OutLink>
        ) : null}
        <OutLink href={profile.robloxUrl}>Game page on Roblox</OutLink>
      </div>
      {profile.links.length === 0 && profile.profiledAt ? (
        <p className="mt-2 text-2xs text-fg-3">No social links in the public descriptions.</p>
      ) : null}
    </section>
  );
}

const robux = (v: number | null) => (v === null ? '—' : `R$ ${v.toLocaleString('en')}`);

/**
 * Honest stand-ins for numbers Roblox only shows a game's owners. Each says how it is made; none
 * is presented as the game's real revenue or retention.
 */
export function EstimatesCard({ profile }: { profile: MarketProfileDto }) {
  const e = profile.estimates;
  const rows: { label: string; value: string; note: string }[] = [
    {
      label: 'Average visit, estimated',
      value: e.visitMinutes === null ? '—' : `${Math.round(e.visitMinutes)} min`,
      note:
        e.visitMinutes === null
          ? 'Needs a day of visit readings.'
          : `Average players × 24 h ÷ ${num(e.visitsPerDay)} visits a day (${e.visitBasis === '7d' ? 'last 7 days' : 'last 24 hours'}). Rejoins count as visits, so real sessions run longer.`,
    },
    {
      label: 'Favorites per 1,000 visits',
      value: e.favoritesPer1kVisits === null ? '—' : String(e.favoritesPer1kVisits),
      note: 'A rough sign of how many visitors want to come back.',
    },
    {
      label: 'Roblox Top Earning chart',
      value: e.topEarningRank === null ? 'Not listed' : `Best #${e.topEarningRank}`,
      note: "Roblox's own ranking by earnings, last 7 days. Actual Robux are private.",
    },
    {
      label: 'Game passes for sale',
      value: profile.passes === null ? '—' : String(profile.passes.count),
      note:
        profile.passes === null
          ? 'Read weekly for the most-played games.'
          : profile.passes.count === 0
            ? 'No passes on sale.'
            : `From ${robux(profile.passes.minPrice)} to ${robux(profile.passes.maxPrice)}, median ${robux(profile.passes.medianPrice)}.`,
    },
  ];
  return (
    <section className="rounded-xl bg-surface p-4 hairline">
      <h2 className="mb-1 text-sm font-medium">Money and engagement signals</h2>
      <p className="mb-3 flex items-start gap-1.5 text-2xs text-fg-3">
        <Info className="mt-px size-3 shrink-0" aria-hidden />
        Revenue and retention are private to a game&apos;s owners. These are public signals and
        estimates, labelled as such.
      </p>
      <dl className="grid gap-3 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.label} className="min-w-0">
            <dt className="text-xs text-fg-3">{r.label}</dt>
            <dd className="font-mono text-lg tabular-nums">{r.value}</dd>
            <p className="text-2xs text-fg-3">{r.note}</p>
          </div>
        ))}
      </dl>
      {profile.profiledAt ? (
        <p className="mt-3 text-2xs text-fg-4">Passes read {formatDay(profile.profiledAt)}.</p>
      ) : null}
    </section>
  );
}
