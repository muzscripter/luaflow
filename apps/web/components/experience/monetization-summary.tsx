'use client';

import type { AuditReportDto, GameStoreDto } from '@luaflow/contracts';
import { PRICE_BANDS, reviewPriceLadder } from '@luaflow/playbook';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { DashCard, DeltaBadge, VerdictChip } from '@/components/dash';
import { InfoTip } from '@/components/dash/hint';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { average, lastDays, latestDay, total } from '@/lib/game-metrics';
import { formatMetric } from '@/lib/insights';
import { usePlaybookCheck } from '@/lib/playbook';
import { keys } from '@/lib/queries';
import { moneyChanges } from '@/lib/money-change';
import { buildScorecard, SCORE_DAYS, type Verdict } from '@/lib/scorecard';
import { useExperience } from './experience-context';
import { useGameInsights } from './game-metrics';

interface MoneyRow {
  id: string;
  plain: string;
  technical: string;
  value: string;
  /** Change against the 28 days before; null without a full earlier window. */
  change: number | null;
  verdict: Verdict | null;
  note: string;
}

/**
 * Money at a glance, Roblox's numbers over 28 days in plain words: Robux earned, paying players,
 * payer conversion (with its traffic light against similar games) and Robux per paying player.
 */
export function MoneyAtAGlance() {
  const { data } = useGameInsights();
  const rows = useMemo<MoneyRow[]>(() => {
    if (!data) return [];
    const metrics = data.metrics;
    const end = latestDay(metrics);
    const find = (id: string) => metrics.find((m) => m.metric === id);
    const revenue = find('DailyRevenue');
    const cvr = find('PayingUsersCVR');
    const dau = find('DailyActiveUsers');
    const changes = moneyChanges(metrics, end);
    const score = buildScorecard({
      metrics,
      benchmarks: data.benchmarks,
      format: formatMetric,
      ...(end ? { end } : {}),
    });
    const pcr = score.find((r) => r.metric.id === 'PayingUsersCVR');
    const arppu = score.find((r) => r.metric.id === 'ARPPU');
    const earned = revenue ? total(lastDays(revenue.points, SCORE_DAYS, end)) : null;
    const players = dau ? average(lastDays(dau.points, SCORE_DAYS, end)) : null;
    const share = cvr ? average(lastDays(cvr.points, SCORE_DAYS, end)) : null;
    const payersPerDay =
      players !== null && share !== null ? players * (share > 1 ? share / 100 : share) : null;
    const out: MoneyRow[] = [
      {
        id: 'revenue',
        plain: 'Robux earned',
        technical: 'DailyRevenue, summed over 28 days',
        value: formatMetric('robux', earned),
        change: changes.revenue,
        verdict: null,
        note: 'Gross Robux as Roblox reports it, before DevEx.',
      },
      {
        id: 'payers',
        plain: 'Paying players a day',
        technical: 'Daily active users × payer conversion',
        value: payersPerDay === null ? '—' : `≈ ${Math.round(payersPerDay).toLocaleString('en')}`,
        change: changes.payers,
        verdict: null,
        note: 'Worked out from daily players and payer conversion.',
      },
    ];
    if (pcr) {
      out.push({
        id: 'pcr',
        plain: pcr.metric.plain,
        technical: pcr.metric.technical,
        value: pcr.value === null ? '—' : formatMetric(pcr.unit, pcr.value),
        change: changes.conversion,
        verdict: pcr.verdict,
        note: pcr.standing ?? pcr.detail,
      });
    }
    if (arppu) {
      out.push({
        id: 'arppu',
        plain: arppu.metric.plain,
        technical: arppu.metric.technical,
        value: arppu.value === null ? '—' : formatMetric('robux', arppu.value),
        change: changes.arppu,
        verdict: null,
        note: arppu.value === null ? arppu.detail : 'Revenue ÷ paying players, per day.',
      });
    }
    return out;
  }, [data]);
  if (rows.length === 0) return null;
  return (
    <DashCard
      title="Money at a glance"
      description={`Last ${SCORE_DAYS} days, from Roblox analytics`}
      padding="none"
    >
      <dl className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {rows.map((row) => (
          <div key={row.id} className="min-w-0 px-3 py-3">
            <dt className="flex items-center gap-1 text-xs text-fg-2">
              {row.plain}
              <InfoTip title={row.technical} side="bottom">
                <span className="block text-tip-fg/90">{row.note}</span>
              </InfoTip>
            </dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="text-xl font-semibold tracking-[-0.01em] text-fg tabular-nums">
                {row.value}
              </span>
              {row.value === '—' ? null : (
                <DeltaBadge
                  value={row.change}
                  better="higher"
                  period="the 28 days before"
                  needsData
                />
              )}
            </dd>
            <dd className="mt-1.5 flex flex-wrap items-center gap-2 text-2xs text-fg-3">
              {row.verdict ? <VerdictChip verdict={row.verdict} /> : null}
              <span className="min-w-0">{row.verdict ? row.note : null}</span>
            </dd>
          </div>
        ))}
      </dl>
    </DashCard>
  );
}

/**
 * Purchase code safety as one row: from the latest code review, whether purchases are granted
 * safely (PurchaseId tracking, receipt handling). Details live on Code reviews.
 */
export function PurchaseCodeRow() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const auditId = project.lastAudit?.id;
  const report = useQuery({
    queryKey: keys.report(org.id, project.id, auditId ?? ''),
    queryFn: () =>
      apiFetch<AuditReportDto>(`/orgs/${org.id}/projects/${project.id}/audit-runs/${auditId}`),
    enabled: Boolean(auditId),
    staleTime: Infinity,
  });
  const issues = (report.data?.findings ?? []).filter(
    (f) =>
      f.category === 'monetization' && f.status !== 'RESOLVED' && f.status !== 'FALSE_POSITIVE',
  );
  const verdict: Verdict = !auditId
    ? 'unknown'
    : report.isPending
      ? 'unknown'
      : issues.length > 0
        ? 'fix'
        : 'good';
  const text = !auditId
    ? 'Not checked yet. Run “Check this place” in the Studio plugin to see whether purchases are handled safely.'
    : report.isPending
      ? 'Reading the latest code review…'
      : issues.length > 0
        ? `${issues.length} purchase ${issues.length === 1 ? 'problem' : 'problems'} in the latest code review, e.g. “${issues[0]!.title}”.`
        : 'The latest code review found no purchase problems (receipts and PurchaseId tracking look right).';
  return (
    <section
      aria-label="Purchase code"
      className="flex flex-col gap-3 rounded-lg bg-surface px-3 py-2.5 hairline shadow-panel sm:flex-row sm:items-center"
    >
      <p className="flex min-w-0 flex-1 items-start gap-2.5 text-sm text-fg">
        {verdict === 'good' ? (
          <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />
        ) : (
          <ShieldAlert
            aria-hidden
            className={
              verdict === 'fix'
                ? 'mt-0.5 size-4 shrink-0 text-danger'
                : 'mt-0.5 size-4 shrink-0 text-fg-3'
            }
          />
        )}
        <span>
          <span className="font-medium">Purchase code: </span>
          {text}
        </span>
      </p>
      <Button asChild size="sm" variant={verdict === 'fix' ? 'primary' : 'secondary'}>
        <Link href={`${href('monetization')}?tab=code`}>
          {verdict === 'fix' ? 'See the problems' : 'Details'}
        </Link>
      </Button>
    </section>
  );
}

/**
 * Money ideas from the checklist that fit this game, each one a button that asks the AI to
 * draft an A/B test for it (the draft waits for a person, as every experiment draft does).
 */
export function MoneyIdeas() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const check = usePlaybookCheck(org.id, project.id);
  const ideas = (check.data?.ideas ?? []).filter((idea) => idea.topic === 'monetization');
  return (
    <DashCard
      title="Ideas to test"
      description="Money ideas from the checklist that fit this game"
      padding="none"
      actions={
        <Link href={href('checklist')} className="text-xs text-fg-2 hover:text-fg">
          Checklist
        </Link>
      }
    >
      {check.isPending ? (
        <p className="px-3 py-3 text-xs text-fg-3">Reading the checklist…</p>
      ) : ideas.length === 0 ? (
        <p className="px-3 py-3 text-xs leading-5 text-fg-3">
          No money ideas fit yet. Answer “About your game” on the Checklist so shipLua knows what
          your game sells, or wait until payer conversion is measured.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {ideas.slice(0, 4).map((idea) => (
            <li
              key={idea.entry}
              className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-fg">{idea.title}</p>
                <p className="mt-0.5 text-xs text-fg-3">{idea.because}</p>
              </div>
              <AskAiButton
                projectId={project.id}
                question={`Draft an A/B test for ${project.name} from the checklist idea “${idea.title}”. Name the exact product, pass or shop screen in this game it changes, the primary metric, and the run time plan_experiment gives. If the game does not have what this idea needs, say so instead of drafting.`}
              >
                Draft a test
              </AskAiButton>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}

/**
 * The price ladder for the passes and products Roblox lists for this game (for sale, with a
 * price): which of the four bands they cover, and the first two notes. Advice only.
 */
export function PriceLadderCard() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const store = useQuery({
    queryKey: ['orgs', org.id, 'projects', project.id, 'store'] as const,
    queryFn: () => apiFetch<GameStoreDto>(`/orgs/${org.id}/store?projectId=${project.id}`),
    staleTime: 60_000,
  });
  const items = useMemo(
    () =>
      [...(store.data?.gamePasses.items ?? []), ...(store.data?.developerProducts.items ?? [])]
        .filter((item) => item.isForSale && item.priceInRobux !== null)
        .map((item) => ({ name: item.name, price: item.priceInRobux! })),
    [store.data],
  );
  const review = useMemo(() => reviewPriceLadder(items.map((item) => item.price)), [items]);
  const readable =
    store.data?.gamePasses.state === 'ready' || store.data?.developerProducts.state === 'ready';
  const verdict: Verdict =
    !readable || items.length === 0
      ? 'unknown'
      : review.missingBands.length === 0
        ? 'good'
        : review.missingBands.length >= 2
          ? 'fix'
          : 'watch';
  return (
    <DashCard
      title="Price ladder"
      description="Your passes and products on Roblox, by price band"
      padding="none"
      actions={
        <Link
          href={`${href('monetization')}?tab=products`}
          className="text-xs text-fg-2 hover:text-fg"
        >
          Every item
        </Link>
      }
    >
      {store.isPending ? (
        <p className="px-3 py-3 text-xs text-fg-3">Reading passes and products from Roblox…</p>
      ) : !readable ? (
        <p className="px-3 py-3 text-xs leading-5 text-fg-3">
          {store.data?.gamePasses.detail ??
            'Passes and products could not be read. Open Products to see why.'}
        </p>
      ) : items.length === 0 ? (
        <p className="px-3 py-3 text-xs leading-5 text-fg-3">
          Nothing is for sale yet. A first item under 150 Robux gets players past their first
          purchase.
        </p>
      ) : (
        <div className="space-y-3 px-3 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <VerdictChip
              verdict={verdict}
              label={
                verdict === 'good'
                  ? 'Every band covered'
                  : `${review.missingBands.length} of 4 bands empty`
              }
            />
            <span className="text-xs text-fg-3">
              {items.length} {items.length === 1 ? 'item' : 'items'} for sale
            </span>
          </div>
          <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {PRICE_BANDS.map((band) => {
              const count = review.items.filter((item) => item.band === band.id).length;
              return (
                <li key={band.id} className="rounded-md bg-bg-subtle px-2.5 py-2 hairline">
                  <p className="text-xs font-medium text-fg">{band.label}</p>
                  <p className="text-2xs text-fg-3">
                    {band.max === Number.POSITIVE_INFINITY
                      ? `${band.min}+ R$`
                      : `${band.min}–${band.max} R$`}
                  </p>
                  <p
                    className={count > 0 ? 'mt-1 text-xs text-ok' : 'mt-1 text-xs text-status-warn'}
                  >
                    {count > 0 ? `${count} ${count === 1 ? 'item' : 'items'}` : 'Empty'}
                  </p>
                </li>
              );
            })}
          </ul>
          {review.notes.slice(0, 2).map((note) => (
            <p key={note} className="text-xs leading-5 text-fg-2">
              {note}
            </p>
          ))}
        </div>
      )}
    </DashCard>
  );
}
