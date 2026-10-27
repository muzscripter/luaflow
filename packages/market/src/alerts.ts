import { withTenant, type DatabaseClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { percentChange } from './scoring.js';

const HOUR_MS = 3_600_000;
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const n = (v: number) => compact.format(Math.round(v));
const pct = (v: number) => `${Math.abs(Math.round(v * 100))}%`;
const THRESHOLDS = [1_000, 10_000, 100_000];

export interface AlertInput {
  name: string;
  avg1: number | null;
  prior1: number | null;
  avg7: number | null;
  peakPlaying: number | null;
  peakAt: Date | null;
  playingAtSave: number | null;
  avg7AtSave: number | null;
  /** Readings after this time are new to this save. */
  since: Date;
}

export interface AlertDraft {
  kind: 'spike' | 'drop' | 'peak' | 'milestone';
  message: string;
}

/** Significant changes on one saved game since it was last checked. Pure, for tests. */
export function alertsFor(g: AlertInput): AlertDraft[] {
  const out: AlertDraft[] = [];
  const day = percentChange(g.avg1, g.prior1);
  if (day !== null && g.avg1 !== null && g.prior1 !== null) {
    if (day >= 0.5 && g.avg1 >= 50) {
      out.push({
        kind: 'spike',
        message: `${g.name}: players up ${pct(day)} in 24 hours (${n(g.avg1)} average against ${n(g.prior1)}).`,
      });
    } else if (day <= -0.4 && g.prior1 >= 50) {
      out.push({
        kind: 'drop',
        message: `${g.name}: players down ${pct(day)} in 24 hours (${n(g.avg1)} average against ${n(g.prior1)}).`,
      });
    }
  }
  if (
    g.peakAt &&
    g.peakPlaying !== null &&
    g.peakAt > g.since &&
    g.peakPlaying >= 50 &&
    g.peakPlaying >= 1.2 * (g.playingAtSave ?? 0)
  ) {
    out.push({
      kind: 'peak',
      message: `${g.name}: new high of ${n(g.peakPlaying)} players, the most we have read.`,
    });
  }
  if (g.avg7 !== null && g.avg7AtSave !== null) {
    for (const t of THRESHOLDS) {
      if (g.avg7AtSave < t && g.avg7 >= t) {
        out.push({
          kind: 'milestone',
          message: `${g.name}: now averages over ${n(t)} players a week after you saved it at ${n(g.avg7AtSave)}.`,
        });
      }
    }
  }
  return out;
}

/**
 * Writes alerts for saved games with alerts on. Runs in the worker for one studio at a time
 * (row-level security). A kind repeats for a game at most once a day; a milestone once ever.
 */
export class MarketAlerts {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async run(): Promise<{ orgs: number; alerts: number }> {
    const now = this.clock();
    const orgs = await this.db.organization.findMany({ select: { id: true } });
    let alerts = 0;
    for (const org of orgs) {
      alerts += await withTenant(this.db, org.id, async (tx) => {
        const saves = await tx.marketSave.findMany({
          where: { orgId: org.id, alerts: true, universe: { hiddenAt: null } },
          include: { universe: true },
        });
        let written = 0;
        for (const s of saves) {
          const u = s.universe;
          const drafts = alertsFor({
            name: u.name,
            avg1: u.avg1,
            prior1: u.prior1,
            avg7: u.avg7,
            peakPlaying: u.peakPlaying,
            peakAt: u.peakAt,
            playingAtSave: s.playingAtSave,
            avg7AtSave: s.avg7AtSave,
            since: s.checkedAt ?? s.savedAt,
          });
          for (const d of drafts) {
            const recent = await tx.marketAlert.findFirst({
              where: {
                orgId: org.id,
                userId: s.userId,
                universeId: s.universeId,
                kind: d.kind,
                ...(d.kind === 'milestone'
                  ? { message: d.message }
                  : { createdAt: { gt: new Date(now.getTime() - 24 * HOUR_MS) } }),
              },
              select: { id: true },
            });
            if (recent) continue;
            await tx.marketAlert.create({
              data: {
                id: uuidv7(),
                orgId: org.id,
                userId: s.userId,
                universeId: s.universeId,
                kind: d.kind,
                message: d.message.slice(0, 300),
                createdAt: now,
              },
            });
            written += 1;
          }
          await tx.marketSave.update({
            where: {
              orgId_userId_universeId: {
                orgId: org.id,
                userId: s.userId,
                universeId: s.universeId,
              },
            },
            data: { checkedAt: now },
          });
        }
        return written;
      });
    }
    return { orgs: orgs.length, alerts };
  }
}
