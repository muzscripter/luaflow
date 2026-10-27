'use client';

import type {
  AdReadinessDto,
  AdVerdict,
  CampaignPlanDto,
  ProjectDto,
  SaveCampaignPlanRequest,
} from '@luaflow/contracts';
import { Check, Megaphone, Minus, Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { useAdReadiness, useCampaignPlanMutations, useCampaignPlans } from '@/lib/insights';
import { InsightSection } from './metrics';

const verdictText: Record<AdVerdict, { title: string; tone: string }> = {
  small_test: { title: 'Ready for a small test', tone: 'text-ok' },
  fix_onboarding_first: { title: 'Fix the first session first', tone: 'text-warn' },
  fix_stability_first: { title: 'Fix crashes first', tone: 'text-danger' },
  collect_more_data: { title: 'Not enough data yet', tone: 'text-fg-2' },
};

/**
 * Whether paying for players makes sense yet, from measured retention and stability only.
 * ShipLua has no ad account access: it never starts, pauses or changes a campaign, and never
 * shows cost per install or return on ad spend it cannot measure.
 */
export function AdReadiness({ project }: { project: ProjectDto }) {
  const { org } = useOrg();
  const readiness = useAdReadiness(org.id, project.id);
  return (
    <InsightSection
      id="ads"
      title="Advertising readiness"
      note="Before paying for players: does the game keep the ones it already gets?"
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
  const measured = data.checks.some((check) => check.value !== null);
  return (
    <div className="rounded-lg bg-surface hairline">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className={cn('text-sm font-semibold', verdict.tone)}>{verdict.title}</p>
          <p className="mt-0.5 max-w-2xl text-sm text-fg-2">
            {data.headline.replace(/^Not enough data yet\.\s*/, '')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
          {measured ? (
            <AskAiButton
              projectId={project.id}
              question={`Is ${project.name} ready for a small paid promotion test? Use the measured retention and crash numbers, say which bars come from Roblox benchmarks and which are rules of thumb, and tell me what to fix first if it is not ready.`}
            >
              Ask why
            </AskAiButton>
          ) : null}
        </div>
      </div>
      <ul className={cn('divide-y divide-line', !measured && 'hidden')}>
        {data.checks.map((check) => (
          <li key={check.metric} className="flex gap-3 px-4 py-2.5 text-sm">
            <span className="mt-0.5" aria-hidden>
              {check.passes === true ? (
                <Check className="size-4 text-ok" />
              ) : check.passes === false ? (
                <X className="size-4 text-danger" />
              ) : (
                <Minus className="size-4 text-fg-3" />
              )}
            </span>
            <span className="sr-only">
              {check.passes === true
                ? 'Passes'
                : check.passes === false
                  ? 'Below the bar'
                  : 'No data'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-fg-2">{check.text}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="border-t border-line px-4 py-3">
        <p className="text-xs font-medium text-fg-3">What this cannot tell you</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-fg-3">
          {data.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </div>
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
            Entered by your team. ShipLua works out cost per play and click rate only from the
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
