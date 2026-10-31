'use client';

import type {
  CreateFundingBudgetRequest,
  CreateFundingSpendRequest,
  FundingBudgetDto,
  FundingOverviewDto,
  FundingSpendCategory,
  FundingSpendEntryDto,
} from '@luaflow/contracts';
import { FUNDING_SPEND_CATEGORY_LABELS } from '@luaflow/contracts';
import { AlertTriangle, PiggyBank, Plus, Wallet } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { useFundingMutations, useFundingOverview } from '@/lib/funding';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';
import { useConfirm } from '@/components/ui/confirm-dialog';

const money = (value: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(
    value,
  );

const robux = (value: number) =>
  `R$${new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(value)}`;

const alertTone: Record<FundingBudgetDto['alert']['level'], string> = {
  ok: 'text-ok',
  warning: 'text-status-warn',
  over: 'text-danger',
};

export function FundingPage() {
  const { org, can } = useOrg();
  const { project } = useExperience();
  const overview = useFundingOverview(org.id, project.id, can('funding.read'));
  const canEdit = can('funding.manage');

  return (
    <SectionPage
      title="Campaigns"
      description="Budget allocated to this game for updates and LiveOps, compared with recorded spend and Roblox revenue signals. Not payouts."
    >
      <QueryState query={overview} permission="read campaigns">
        {(data) => <FundingBody data={data} canEdit={canEdit} />}
      </QueryState>
    </SectionPage>
  );
}

function FundingBody({ data, canEdit }: { data: FundingOverviewDto; canEdit: boolean }) {
  const [budgetForm, setBudgetForm] = useState<FundingBudgetDto | 'new' | null>(null);
  const [spendForm, setSpendForm] = useState(false);

  return (
    <div className="space-y-6">
      <SummaryPanel data={data} />
      <RevenuePanel revenue={data.revenue} />

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-fg">Budgets</h2>
            <p className="text-xs text-fg-3">
              Amounts your studio allocates. Remaining is allocation minus recorded spend — revenue
              stays in Robux and is shown separately.
            </p>
          </div>
          {canEdit && budgetForm === null ? (
            <Button size="sm" onClick={() => setBudgetForm('new')}>
              <Plus aria-hidden />
              Add budget
            </Button>
          ) : null}
        </div>
        {budgetForm ? (
          <BudgetForm
            budget={budgetForm === 'new' ? null : budgetForm}
            onDone={() => setBudgetForm(null)}
          />
        ) : null}
        {data.budgets.length === 0 ? (
          budgetForm ? null : (
            <EmptyState icon={Wallet} title="No campaign budgets">
              Add an allocation for an update, season, or LiveOps window, then record spend against
              it.
            </EmptyState>
          )
        ) : (
          <ul className="divide-y divide-line rounded-lg hairline">
            {data.budgets.map((budget) => (
              <li
                key={budget.id}
                className="flex flex-wrap items-start justify-between gap-3 px-3 py-3"
              >
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-medium text-fg">{budget.name}</p>
                  <p className="text-xs text-fg-3 tabular-nums">
                    {money(budget.totalAllocated, budget.currency)} allocated ·{' '}
                    {money(budget.totalSpend, budget.currency)} spent ·{' '}
                    <span className={cn(budget.remaining < 0 && 'text-danger')}>
                      {money(budget.remaining, budget.currency)} remaining
                    </span>
                  </p>
                  <p className={cn('text-xs', alertTone[budget.alert.level])}>
                    {budget.alert.level !== 'ok' ? (
                      <AlertTriangle className="mr-1 inline size-3" aria-hidden />
                    ) : null}
                    {budget.alert.message}
                  </p>
                  {budget.periodStartsOn || budget.periodEndsOn ? (
                    <p className="text-2xs text-fg-3">
                      Period{' '}
                      {[budget.periodStartsOn, budget.periodEndsOn].filter(Boolean).join(' → ')}
                    </p>
                  ) : null}
                </div>
                {canEdit ? (
                  <Button size="sm" variant="ghost" onClick={() => setBudgetForm(budget)}>
                    Edit
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-fg">Spend</h2>
            <p className="text-xs text-fg-3">
              Manual entries: update costs, ads, contractors, tools. Optional link to an update or
              task.
            </p>
          </div>
          {canEdit && data.budgets.length > 0 && !spendForm ? (
            <Button size="sm" onClick={() => setSpendForm(true)}>
              <Plus aria-hidden />
              Add spend
            </Button>
          ) : null}
        </div>
        {spendForm ? <SpendForm budgets={data.budgets} onDone={() => setSpendForm(false)} /> : null}
        {data.spend.length === 0 ? (
          spendForm ? null : (
            <EmptyState icon={PiggyBank} title="No spend recorded">
              {data.budgets.length === 0
                ? 'Create a budget first, then log what you spent against it.'
                : 'Log update costs, ads, contractors, or other spend against a budget.'}
            </EmptyState>
          )
        ) : (
          <SpendTable entries={data.spend} budgets={data.budgets} canEdit={canEdit} />
        )}
      </section>
    </div>
  );
}

function SummaryPanel({ data }: { data: FundingOverviewDto }) {
  const { totals } = data;
  const currency = totals.currency;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Stat
        label="Allocated"
        value={currency ? money(totals.allocated, currency) : '—'}
        hint={currency ? undefined : 'Mixed currencies'}
      />
      <Stat
        label="Spent"
        value={currency ? money(totals.spend, currency) : '—'}
        hint={currency ? undefined : 'Mixed currencies'}
      />
      <Stat
        label="Remaining"
        value={currency ? money(totals.remaining, currency) : '—'}
        hint={totals.alert.message}
        tone={
          totals.alert.level === 'over'
            ? 'danger'
            : totals.alert.level === 'warning'
              ? 'warn'
              : undefined
        }
      />
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'danger' | 'warn';
}) {
  return (
    <div className="rounded-lg bg-surface px-4 py-3 hairline">
      <p className="text-xs text-fg-3">{label}</p>
      <p
        className={cn(
          'mt-1 text-lg font-semibold tabular-nums tracking-tight',
          tone === 'danger' && 'text-danger',
          tone === 'warn' && 'text-status-warn',
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-2xs text-fg-3">{hint}</p> : null}
    </div>
  );
}

function RevenuePanel({ revenue }: { revenue: FundingOverviewDto['revenue'] }) {
  return (
    <div className="rounded-lg bg-surface px-4 py-3 hairline">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-fg">Revenue context</h2>
          <p className="mt-0.5 text-xs text-fg-3">{revenue.label}</p>
        </div>
        {revenue.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
      </div>
      {revenue.available ? (
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-fg-3">Lifetime (stored days)</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">
              {revenue.lifetimeRobux === null ? '—' : robux(revenue.lifetimeRobux)}
              <span className="ml-2 text-xs font-normal text-fg-3">
                {revenue.dayCount} day{revenue.dayCount === 1 ? '' : 's'}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-3">Recent ({revenue.recentDays} days)</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums">
              {revenue.recentRobux === null ? '—' : robux(revenue.recentRobux)}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-sm text-fg-2">
          No DailyRevenue observations stored for this experience yet. Connect Roblox analytics and
          refresh Insights to populate them.
        </p>
      )}
      <p className="mt-3 text-2xs text-fg-3">{revenue.disclaimer}</p>
    </div>
  );
}

function SpendTable({
  entries,
  budgets,
  canEdit,
}: {
  entries: FundingSpendEntryDto[];
  budgets: FundingBudgetDto[];
  canEdit: boolean;
}) {
  const confirm = useConfirm();
  const { org, csrfToken } = useOrg();
  const { project } = useExperience();
  const { removeSpend } = useFundingMutations(org.id, project.id, csrfToken);
  const budgetName = (id: string) => budgets.find((b) => b.id === id)?.name ?? 'Budget';

  return (
    <ul className="divide-y divide-line rounded-lg hairline">
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
        >
          <div className="min-w-0">
            <p className="text-sm text-fg">
              {money(entry.amount, entry.currency)}
              <span className="ml-2 text-xs text-fg-3">
                {FUNDING_SPEND_CATEGORY_LABELS[entry.category]} · {entry.spentOn}
              </span>
            </p>
            <p className="text-xs text-fg-3">
              {budgetName(entry.budgetId)}
              {entry.release ? ` · Update: ${entry.release.name}` : ''}
              {entry.task ? ` · Task #${entry.task.number}` : ''}
              {entry.notes ? ` · ${entry.notes}` : ''}
            </p>
          </div>
          {canEdit ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={removeSpend.isPending}
              onClick={() => {
                void confirm({
                  title: 'Remove this spend entry?',
                  confirmLabel: 'Remove',
                  tone: 'danger',
                }).then((ok) => {
                  if (ok) removeSpend.mutate(entry.id);
                });
              }}
            >
              Remove
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function BudgetForm({ budget, onDone }: { budget: FundingBudgetDto | null; onDone: () => void }) {
  const confirm = useConfirm();
  const { org, csrfToken } = useOrg();
  const { project } = useExperience();
  const { createBudget, updateBudget, removeBudget } = useFundingMutations(
    org.id,
    project.id,
    csrfToken,
  );
  const error = createBudget.error ?? updateBudget.error ?? removeBudget.error;
  const fieldError = (path: string) =>
    error instanceof ApiError
      ? error.body.details?.find((d) => d.path === path)?.message
      : undefined;
  const pending = createBudget.isPending || updateBudget.isPending || removeBudget.isPending;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => formText(form, name).trim() || null;
    const allocated = Number(formText(form, 'totalAllocated').trim());
    const thresholdRaw = formText(form, 'alertThresholdPct').trim();
    const body: CreateFundingBudgetRequest = {
      name: formText(form, 'name').trim(),
      totalAllocated: allocated,
      currency: (formText(form, 'currency').trim() || 'USD').toUpperCase(),
      periodStartsOn: text('periodStartsOn'),
      periodEndsOn: text('periodEndsOn'),
      notes: text('notes'),
      alertThresholdPct: thresholdRaw === '' ? 80 : Number(thresholdRaw),
    };
    if (budget) {
      updateBudget.mutate({ id: budget.id, body }, { onSuccess: onDone });
    } else {
      createBudget.mutate(body, { onSuccess: onDone });
    }
  };

  const id = (name: string) => `funding-budget-${name}`;
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-surface p-4 hairline" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor={id('name')} error={fieldError('name')}>
          <Input id={id('name')} name="name" required maxLength={100} defaultValue={budget?.name} />
        </Field>
        <Field label="Currency" htmlFor={id('currency')} error={fieldError('currency')}>
          <Input
            id={id('currency')}
            name="currency"
            maxLength={3}
            defaultValue={budget?.currency ?? 'USD'}
          />
        </Field>
        <Field
          label="Total allocated"
          htmlFor={id('totalAllocated')}
          error={fieldError('totalAllocated')}
        >
          <Input
            id={id('totalAllocated')}
            name="totalAllocated"
            type="number"
            min={0}
            step="0.01"
            required
            defaultValue={budget?.totalAllocated ?? ''}
          />
        </Field>
        <Field
          label="Alert at % spent"
          htmlFor={id('alertThresholdPct')}
          hint="Warn when spend reaches this percent"
          error={fieldError('alertThresholdPct')}
        >
          <Input
            id={id('alertThresholdPct')}
            name="alertThresholdPct"
            type="number"
            min={1}
            max={100}
            defaultValue={budget?.alertThresholdPct ?? 80}
          />
        </Field>
        <Field label="Period starts" htmlFor={id('periodStartsOn')}>
          <Input
            id={id('periodStartsOn')}
            name="periodStartsOn"
            type="date"
            defaultValue={budget?.periodStartsOn ?? ''}
          />
        </Field>
        <Field label="Period ends" htmlFor={id('periodEndsOn')} error={fieldError('periodEndsOn')}>
          <Input
            id={id('periodEndsOn')}
            name="periodEndsOn"
            type="date"
            defaultValue={budget?.periodEndsOn ?? ''}
          />
        </Field>
      </div>
      <Field label="Notes" htmlFor={id('notes')}>
        <Textarea
          id={id('notes')}
          name="notes"
          rows={2}
          maxLength={2000}
          defaultValue={budget?.notes ?? ''}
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
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {budget ? 'Save budget' : 'Create budget'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        {budget ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-danger"
            disabled={pending}
            onClick={() => {
              void confirm({
                title: 'Delete this budget and its spend entries?',
                confirmLabel: 'Delete',
                tone: 'danger',
              }).then((ok) => {
                if (ok) removeBudget.mutate(budget.id, { onSuccess: onDone });
              });
            }}
          >
            Delete
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function SpendForm({ budgets, onDone }: { budgets: FundingBudgetDto[]; onDone: () => void }) {
  const { org, csrfToken } = useOrg();
  const { project } = useExperience();
  const { createSpend } = useFundingMutations(org.id, project.id, csrfToken);
  const error = createSpend.error;
  const fieldError = (path: string) =>
    error instanceof ApiError
      ? error.body.details?.find((d) => d.path === path)?.message
      : undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => formText(form, name).trim() || null;
    const body: CreateFundingSpendRequest = {
      budgetId: formText(form, 'budgetId').trim(),
      amount: Number(formText(form, 'amount').trim()),
      category: formText(form, 'category').trim() as FundingSpendCategory,
      spentOn: formText(form, 'spentOn').trim(),
      notes: text('notes'),
      releaseId: text('releaseId'),
      taskId: text('taskId'),
    };
    createSpend.mutate(body, { onSuccess: onDone });
  };

  const id = (name: string) => `funding-spend-${name}`;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-surface p-4 hairline" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Budget" htmlFor={id('budgetId')} error={fieldError('budgetId')}>
          <Select id={id('budgetId')} name="budgetId" required defaultValue={budgets[0]?.id}>
            {budgets.map((budget) => (
              <option key={budget.id} value={budget.id}>
                {budget.name} ({budget.currency})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Category" htmlFor={id('category')}>
          <Select id={id('category')} name="category" defaultValue="UPDATE">
            {(Object.keys(FUNDING_SPEND_CATEGORY_LABELS) as FundingSpendCategory[]).map((key) => (
              <option key={key} value={key}>
                {FUNDING_SPEND_CATEGORY_LABELS[key]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount" htmlFor={id('amount')} error={fieldError('amount')}>
          <Input id={id('amount')} name="amount" type="number" min={0} step="0.01" required />
        </Field>
        <Field label="Date" htmlFor={id('spentOn')} error={fieldError('spentOn')}>
          <Input id={id('spentOn')} name="spentOn" type="date" required defaultValue={today} />
        </Field>
        <Field
          label="Update id (optional)"
          htmlFor={id('releaseId')}
          hint="UUID of a planned update"
          error={fieldError('releaseId')}
        >
          <Input id={id('releaseId')} name="releaseId" maxLength={36} />
        </Field>
        <Field
          label="Task id (optional)"
          htmlFor={id('taskId')}
          hint="UUID of a task"
          error={fieldError('taskId')}
        >
          <Input id={id('taskId')} name="taskId" maxLength={36} />
        </Field>
      </div>
      <Field label="Notes" htmlFor={id('notes')}>
        <Textarea id={id('notes')} name="notes" rows={2} maxLength={2000} />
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
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={createSpend.isPending}>
          Record spend
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onDone}
          disabled={createSpend.isPending}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
