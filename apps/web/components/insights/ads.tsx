'use client';

import type {
  AcquisitionGroup,
  AdReadinessDto,
  AdVerdict,
  CampaignPlanDto,
  ProjectDto,
  SaveCampaignPlanRequest,
} from '@luaflow/contracts';
import { Megaphone, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { InfoTip } from '@/components/dash/hint';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { VerdictChip } from '@/components/dash';
import type { Verdict } from '@/lib/scorecard';
import { formText } from '@/lib/form';
import { useAdReadiness, useCampaignPlanMutations, useCampaignPlans } from '@/lib/insights';
import { InsightSection } from './metrics';

const verdictText: Record<AdVerdict, { title: string; chip: string; light: Verdict }> = {
  lower_ad_spend: { title: 'Lower ad spend', chip: 'Lower', light: 'good' },
  keep_ad_spend: { title: 'Keep the budget as it is', chip: 'Keep', light: 'good' },
  ads_carry_growth: { title: 'Ads carry growth for now', chip: 'Keep, capped', light: 'watch' },
  try_small_test: { title: 'Try a small ad test', chip: 'Small test', light: 'watch' },
  skip_ads: { title: 'No need to pay for players yet', chip: 'Skip ads', light: 'good' },
  collect_more_data: { title: 'Not enough players yet', chip: 'Not enough data', light: 'unknown' },
  no_source_data: {
    title: 'Waiting for acquisition data',
    chip: 'Not enough data',
    light: 'unknown',
  },
};

/** Chart-scale colours per acquisition group. Paid ads use brand cobalt so they stay apart from Home. */
const GROUP_COLOR: Record<AcquisitionGroup, string> = {
  home: 'var(--color-chart-1)',
  ads: 'var(--color-brand)',
  search: 'var(--color-chart-2)',
  charts: 'var(--color-chart-3)',
  friends: 'var(--color-chart-4)',
  other: 'var(--color-chart-5)',
};

const whole = new Intl.NumberFormat('en');
const pct = (share: number) => `${Math.round(share * 100)}%`;

/**
 * Should the game run ads, and how much: read from where new players come from. When Home
 * recommendations already bring more players than ads, spend can come down. shipLua has no ad
 * account access: it never starts, pauses or changes a campaign, and never shows cost per
 * install or return on ad spend it cannot measure.
 */
export function AdReadiness({ project }: { project: ProjectDto }) {
  const { org } = useOrg();
  const readiness = useAdReadiness(org.id, project.id);
  return (
    <InsightSection
      id="ads"
      title="Ads and acquisition"
      note="Where new players come from, and what that means for your ad budget."
    >
      <QueryState query={readiness} permission="read analytics">
        {(data) => <Readiness data={data} project={project} />}
      </QueryState>
      <CampaignPlans project={project} />
    </InsightSection>
  );
}

function Readiness({ data, project }: { data: AdReadinessDto; project: ProjectDto }) {
  const verdict = verdictText[data.verdict];
  const { mix } = data;
  return (
    <div className="overflow-hidden rounded-xl bg-surface hairline shadow-panel">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <VerdictChip
              verdict={verdict.light}
              label={verdict.chip}
              className="px-2.5 py-1 text-xs"
            />
            <p className="text-[15px] font-semibold tracking-[-0.01em] text-fg">{verdict.title}</p>
          </div>
          <p className="mt-1.5 max-w-2xl text-sm text-fg-2">{data.headline}</p>
          {data.advice[0] ? (
            <p className="mt-1.5 max-w-2xl text-sm text-fg">
              <span className="font-medium">Do this: </span>
              {data.advice[0]}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {data.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
          {mix ? (
            <AskAiButton
              projectId={project.id}
              question={`Look at where ${project.name}'s new players come from (Home recommendations versus ads) and tell me whether to lower, keep or raise ad spend, by how much per step, and how to check the result. Say what you cannot know without our spend numbers.`}
            >
              Ask why
            </AskAiButton>
          ) : null}
        </div>
      </div>
      <details className="group/ads border-b border-line">
        <summary className="cursor-pointer px-4 py-2.5 text-xs font-medium text-fg-2 select-none hover:text-fg">
          Details: where new players come from, every step and the context
        </summary>
        {mix && mix.totalPlayers > 0 ? (
          <div className="grid gap-6 border-t border-line px-4 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs text-fg-3">
                {whole.format(Math.round(mix.totalPlayers))} new players in the last {mix.days}{' '}
                days, by source
                <InfoTip title="Where this comes from">
                  Roblox’s Analytics Query API: unique players by acquisition source. Players who
                  came back through Continue play are left out, so the shares are new players only.
                </InfoTip>
              </p>
              <div
                className="mt-2 flex h-3 overflow-hidden rounded-full bg-surface-2"
                role="img"
                aria-label={mix.groups.map((g) => `${g.label} ${pct(g.share)}`).join(', ')}
              >
                {mix.groups.map((g) => (
                  <span
                    key={g.group}
                    style={{ width: `${g.share * 100}%`, background: GROUP_COLOR[g.group] }}
                    className="h-full first:rounded-l-full last:rounded-r-full"
                  />
                ))}
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-3">
                {mix.groups.map((g) => (
                  <li key={g.group} className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: GROUP_COLOR[g.group] }}
                    />
                    <span className="min-w-0 flex-1 truncate text-fg-2">{g.label}</span>
                    <span className="text-fg tabular-nums">{pct(g.share)}</span>
                  </li>
                ))}
              </ul>
              <details className="mt-3 text-xs text-fg-3">
                <summary className="cursor-pointer select-none hover:text-fg-2">
                  Every source as Roblox names it
                </summary>
                <ul className="mt-2 space-y-1">
                  {mix.sources.map((source) => (
                    <li key={source.source} className="flex justify-between gap-3 tabular-nums">
                      <span>
                        {source.label}
                        {source.group === 'returning' ? ' (returning players, not counted)' : ''}
                      </span>
                      <span>{whole.format(Math.round(source.players))}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
            {data.advice.length > 0 ? (
              <div className="rounded-lg bg-bg-subtle p-3 hairline">
                <p className="text-xs font-medium text-fg">What to do with the budget</p>
                <ol className="mt-2 space-y-2 text-[13px] leading-5 text-fg-2">
                  {data.advice.map((line, index) => (
                    <li key={line} className="flex gap-2">
                      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-brand/15 text-2xs font-medium text-accent">
                        {index + 1}
                      </span>
                      {line}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </div>
        ) : data.advice.length > 0 ? (
          <ul className="list-disc space-y-1 border-b border-line px-4 py-3 pl-8 text-sm text-fg-2">
            {data.advice.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        {data.checks.some((check) => check.value !== null) ? (
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-line px-4 py-2.5 text-xs text-fg-3">
            <span className="font-medium text-fg-2">For context</span>
            {data.checks.map((check) => (
              <span key={check.metric}>{check.text}</span>
            ))}
          </div>
        ) : null}
      </details>
      <details className="px-4 py-3">
        <summary className="cursor-pointer text-xs font-medium text-fg-3 select-none hover:text-fg-2">
          What this cannot tell you
        </summary>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-fg-3">
          {data.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

const STATUS_LABEL: Record<CampaignPlanDto['status'], string> = {
  PLANNED: 'Planned',
  RUNNING: 'Running',
  ENDED: 'Ended',
  CANCELED: 'Canceled',
};

const money = (value: number | null, currency: string) =>
  value === null
    ? null
    : new Intl.NumberFormat('en', { style: 'currency', currency }).format(value);

/** Campaigns the team writes down by hand, so their numbers sit next to the game's. */
function CampaignPlans({ project }: { project: ProjectDto }) {
  const { org, can } = useOrg();
  const plans = useCampaignPlans(org.id, project.id);
  const [editing, setEditing] = useState<CampaignPlanDto | 'new' | null>(null);
  const canEdit = can('campaign.manage');
  return (
    <div className="mt-6">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-fg">Campaign plans</h3>
          <p className="text-xs text-fg-3">
            Entered by your team. shipLua works out cost per play and click rate only from the
            numbers you enter, and never connects to an ad account.
          </p>
        </div>
        {canEdit && editing === null ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            Add plan
          </Button>
        ) : null}
      </div>
      {editing ? (
        <PlanForm
          project={project}
          plan={editing === 'new' ? null : editing}
          onDone={() => setEditing(null)}
        />
      ) : null}
      <QueryState query={plans}>
        {(items) =>
          items.length === 0 ? (
            editing ? null : (
              <EmptyState icon={Megaphone} title="No campaign plans">
                Write down a planned sponsored test with its budget, then the spend, clicks and
                plays once it ran.
              </EmptyState>
            )
          ) : (
            <ul className="divide-y divide-line rounded-lg hairline">
              {items.map((plan) => (
                <li
                  key={plan.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-fg">
                      {plan.name}
                      <span className="ml-2 text-xs text-fg-3">
                        {STATUS_LABEL[plan.status]}
                        {plan.channel ? ` · ${plan.channel}` : ''}
                      </span>
                    </p>
                    <p className="text-xs text-fg-3 tabular-nums">
                      {[
                        plan.budget !== null ? `Budget ${money(plan.budget, plan.currency)}` : null,
                        plan.spend !== null ? `Spent ${money(plan.spend, plan.currency)}` : null,
                        plan.derived.costPerPlay !== null
                          ? `${money(plan.derived.costPerPlay, plan.currency)} per play`
                          : null,
                        plan.derived.clickThroughRate !== null
                          ? `${(plan.derived.clickThroughRate * 100).toFixed(2)}% click rate`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'No numbers entered yet'}
                    </p>
                  </div>
                  {canEdit ? (
                    <Button size="sm" variant="ghost" onClick={() => setEditing(plan)}>
                      Edit
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}

const optionalNumber = (form: FormData, name: string): number | null => {
  const raw = formText(form, name).trim();
  if (raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};

function PlanForm({
  project,
  plan,
  onDone,
}: {
  project: ProjectDto;
  plan: CampaignPlanDto | null;
  onDone: () => void;
}) {
  const { org, csrfToken } = useOrg();
  const { save, remove } = useCampaignPlanMutations(org.id, project.id, csrfToken);
  const error = save.error ?? remove.error;
  const fieldError = (path: string) =>
    error instanceof ApiError
      ? error.body.details?.find((d) => d.path === path)?.message
      : undefined;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => formText(form, name).trim() || null;
    const body: SaveCampaignPlanRequest = {
      projectId: project.id,
      name: formText(form, 'name').trim(),
      goal: text('goal'),
      channel: text('channel'),
      status: formText(form, 'status') as CampaignPlanDto['status'],
      budget: optionalNumber(form, 'budget'),
      currency: (formText(form, 'currency').trim() || 'USD').toUpperCase(),
      startsOn: text('startsOn'),
      endsOn: text('endsOn'),
      spend: optionalNumber(form, 'spend'),
      impressions: optionalNumber(form, 'impressions'),
      clicks: optionalNumber(form, 'clicks'),
      plays: optionalNumber(form, 'plays'),
      notes: text('notes'),
    };
    save.mutate({ ...(plan ? { id: plan.id } : {}), body }, { onSuccess: onDone });
  };
  const id = (name: string) => `plan-${name}`;
  return (
    <form
      onSubmit={submit}
      className="mb-3 space-y-3 rounded-lg bg-surface p-4 hairline"
      noValidate
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor={id('name')} error={fieldError('name')}>
          <Input id={id('name')} name="name" required maxLength={100} defaultValue={plan?.name} />
        </Field>
        <Field
          label="Where it runs"
          htmlFor={id('channel')}
          hint="For example Roblox Ads or a creator"
        >
          <Input
            id={id('channel')}
            name="channel"
            maxLength={60}
            defaultValue={plan?.channel ?? ''}
          />
        </Field>
        <Field label="Status" htmlFor={id('status')}>
          <Select id={id('status')} name="status" defaultValue={plan?.status ?? 'PLANNED'}>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency" htmlFor={id('currency')} error={fieldError('currency')}>
          <Input
            id={id('currency')}
            name="currency"
            maxLength={3}
            defaultValue={plan?.currency ?? 'USD'}
          />
        </Field>
        <Field label="Starts" htmlFor={id('startsOn')}>
          <Input
            id={id('startsOn')}
            name="startsOn"
            type="date"
            defaultValue={plan?.startsOn ?? ''}
          />
        </Field>
        <Field label="Ends" htmlFor={id('endsOn')} error={fieldError('endsOn')}>
          <Input id={id('endsOn')} name="endsOn" type="date" defaultValue={plan?.endsOn ?? ''} />
        </Field>
        <Field label="Budget" htmlFor={id('budget')} error={fieldError('budget')}>
          <Input
            id={id('budget')}
            name="budget"
            inputMode="decimal"
            defaultValue={plan?.budget ?? ''}
          />
        </Field>
        <Field label="Spent so far" htmlFor={id('spend')} error={fieldError('spend')}>
          <Input
            id={id('spend')}
            name="spend"
            inputMode="decimal"
            defaultValue={plan?.spend ?? ''}
          />
        </Field>
        <Field label="Impressions" htmlFor={id('impressions')} error={fieldError('impressions')}>
          <Input
            id={id('impressions')}
            name="impressions"
            inputMode="numeric"
            defaultValue={plan?.impressions ?? ''}
          />
        </Field>
        <Field label="Clicks" htmlFor={id('clicks')} error={fieldError('clicks')}>
          <Input
            id={id('clicks')}
            name="clicks"
            inputMode="numeric"
            defaultValue={plan?.clicks ?? ''}
          />
        </Field>
        <Field
          label="Plays from the campaign"
          htmlFor={id('plays')}
          error={fieldError('plays')}
          hint="From the ad platform's own report"
        >
          <Input
            id={id('plays')}
            name="plays"
            inputMode="numeric"
            defaultValue={plan?.plays ?? ''}
          />
        </Field>
        <Field label="Goal" htmlFor={id('goal')}>
          <Input id={id('goal')} name="goal" maxLength={500} defaultValue={plan?.goal ?? ''} />
        </Field>
      </div>
      <Field label="Notes" htmlFor={id('notes')}>
        <Textarea
          id={id('notes')}
          name="notes"
          rows={2}
          maxLength={2000}
          defaultValue={plan?.notes ?? ''}
        />
      </Field>
      <FormError
        message={
          error instanceof ApiError && !error.body.details?.length
            ? error.body.message
            : error && !(error instanceof ApiError)
              ? 'That did not save. Try again.'
              : null
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={save.isPending}>
          {plan ? 'Save plan' : 'Add plan'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        {plan ? (
          <Button
            size="sm"
            variant="danger"
            className="ml-auto"
            disabled={remove.isPending}
            onClick={() => remove.mutate(plan.id, { onSuccess: onDone })}
          >
            Delete
          </Button>
        ) : null}
      </div>
    </form>
  );
}
