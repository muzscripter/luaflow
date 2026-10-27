import type { MarketCardDto, MarketReasonDto } from '@luaflow/contracts';

const DAY_MS = 86_400_000;

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const n = (v: number) => compact.format(Math.round(v));
const pct = (v: number) => `${Math.abs(Math.round(v * 100))}%`;
const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * Plain sentences on why a game was surfaced, each tied to stored numbers. Only facts the data
 * supports are stated; nothing here is advice.
 */
export function explain(g: MarketCardDto, now: Date): MarketReasonDto[] {
  const out: MarketReasonDto[] = [];
  if (g.foundEarly && g.firstPlaying !== null && g.avg7 !== null) {
    out.push({
      tone: 'up',
      text: `Found early: our first reading on ${date.format(new Date(g.firstSeenAt))} showed ${n(g.firstPlaying)} players. It now averages ${n(g.avg7)}.`,
    });
  }
  if (g.change7 !== null && g.avg7 !== null && g.prior7 !== null) {
    out.push({
      tone: g.change7 > 0.02 ? 'up' : g.change7 < -0.02 ? 'down' : 'neutral',
      text: `Players ${g.change7 >= 0 ? 'up' : 'down'} ${pct(g.change7)} week over week (${n(g.avg7)} average against ${n(g.prior7)}).`,
    });
  }
  if (g.change1 !== null && Math.abs(g.change1) >= 0.05) {
    out.push({
      tone: g.change1 > 0 ? 'up' : 'down',
      text: `${g.change1 > 0 ? 'Up' : 'Down'} ${pct(g.change1)} in the last 24 hours${
        g.change7 !== null && g.change1 > 0 && g.change1 > g.change7 / 7
          ? ', faster than its weekly pace'
          : ''
      }.`,
    });
  }
  if (g.change30 !== null) {
    out.push({
      tone: g.change30 > 0.02 ? 'up' : g.change30 < -0.02 ? 'down' : 'neutral',
      text: `${g.change30 >= 0 ? 'Up' : 'Down'} ${pct(g.change30)} over 30 days, so this is ${
        g.change30 > 0 && (g.change7 ?? 0) > 0
          ? 'a sustained trend, not one busy weekend'
          : 'worth checking against the weekly number'
      }.`,
    });
  }
  if (g.avg7 !== null) {
    if (g.avg7 >= 10_000) {
      out.push({
        tone: 'neutral',
        text: `Already popular: ${n(g.avg7)} average players. Growth here is from a large base, not an early find.`,
      });
    } else if (g.avg7 < 1000 && (g.change7 ?? 0) > 0) {
      out.push({
        tone: 'up',
        text: `Still small at ${n(g.avg7)} average players, so it is growing before most people notice it.`,
      });
    }
  }
  if (g.createdAt) {
    const age = (now.getTime() - new Date(g.createdAt).getTime()) / DAY_MS;
    if (age <= 90)
      out.push({ tone: 'up', text: `Created ${Math.max(1, Math.round(age))} days ago.` });
  }
  if (g.visitsGain7 !== null && g.visits !== null && g.visits - g.visitsGain7 > 0) {
    const growth = g.visitsGain7 / (g.visits - g.visitsGain7);
    if (growth >= 0.05) {
      out.push({
        tone: 'up',
        text: `Visits up ${pct(growth)} this week (${n(g.visitsGain7)} new visits).`,
      });
    }
  }
  const votes = (g.upVotes ?? 0) + (g.downVotes ?? 0);
  if (g.likeRatio !== null && votes >= 100) {
    if (g.likeRatio >= 0.88) {
      out.push({ tone: 'up', text: `${pct(g.likeRatio)} of ${n(votes)} votes are likes.` });
    } else if (g.likeRatio < 0.7) {
      out.push({ tone: 'down', text: `Only ${pct(g.likeRatio)} of ${n(votes)} votes are likes.` });
    }
  }
  if (g.playing !== null && g.peakPlaying !== null && g.peakPlaying > 0) {
    const share = g.playing / g.peakPlaying;
    if (share >= 0.9 && g.peakPlaying >= 50) {
      out.push({ tone: 'up', text: 'At or near the highest player count we have read.' });
    } else if (share <= 0.4 && g.peakPlaying >= 100) {
      out.push({
        tone: 'down',
        text: `${pct(1 - share)} below the highest count we have read (${n(g.peakPlaying)}).`,
      });
    }
  }
  if (g.updateDriven && (g.change7 ?? 0) > 0) {
    out.push({
      tone: 'neutral',
      text: 'Updated in the last 7 days, so part of the growth may come from the update.',
    });
  }
  return out;
}
