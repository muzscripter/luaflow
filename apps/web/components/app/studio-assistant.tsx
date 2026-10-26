'use client';

import type {
  AssistantRunDto,
  AssistantTaskDto,
  EvidenceRefDto,
  GameProfileDto,
  GameProfileInput,
  ProjectDto,
  UpdateCadenceDto,
} from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Loader2,
  Map as MapIcon,
  MessageCircleQuestion,
  MessagesSquare,
  Megaphone,
  Repeat,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge, EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { timeAgo } from '@/lib/format';
import {
  keys,
  useAssistantRuns,
  useAssistantSettings,
  useFeedback,
  useGameProfile,
} from '@/lib/queries';

export const TASKS: {
  task: Exclude<AssistantTaskDto, 'QUESTION'>;
  label: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    task: 'UPDATE_PLAN',
    label: 'Plan my next update',
    description: 'A short roadmap from feedback, open issues and your goals.',
    icon: MapIcon,
  },
  {
    task: 'FEEDBACK_THEMES',
    label: 'What are players saying?',
    description: 'Groups feedback into themes and says which to act on first.',
    icon: MessagesSquare,
  },
  {
    task: 'MONETIZATION_REVIEW',
    label: 'How can this earn more?',
    description: 'Products, passes and purchase handling, without dark patterns.',
    icon: Wallet,
  },
  {
    task: 'RETENTION_IDEAS',
    label: 'Keep players coming back',
    description: 'First session, daily reasons to return, long-term goals.',
    icon: Repeat,
  },
  {
    task: 'PLAYER_NOTES',
    label: 'Write update notes',
    description: 'Ready-to-post notes for players from your latest plan.',
    icon: Megaphone,
  },
];

export const taskLabel = (task: AssistantTaskDto) =>
  task === 'QUESTION' ? 'Your question' : (TASKS.find((t) => t.task === task)?.label ?? task);

export function StudioAssistant({ project }: { project: ProjectDto }) {
  const { org, can } = useOrg();
  const settings = useAssistantSettings(org.id);
  const runs = useAssistantRuns(org.id, project.id);
  const [openId, setOpenId] = useState<string | null>(null);
  const latest = runs.data?.[0];
  const selected = runs.data?.find((r) => r.id === openId) ?? latest;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
      <div className="min-w-0 space-y-4">
        {settings.data?.provider === 'off' ? (
          <ErrorState title="The assistant is not set up on this server">
            An administrator needs to add an Anthropic API key. Everything else keeps working.
          </ErrorState>
        ) : settings.data && !settings.data.enabled ? (
          <ErrorState title="The assistant is turned off for this workspace">
            An owner or admin can turn it back on in workspace settings.
          </ErrorState>
        ) : can('assistant.run') ? (
          <AskPanel
            project={project}
            onStarted={(id) => setOpenId(id)}
            demo={settings.data?.provider === 'mock'}
            usage={
              settings.data
                ? { used: settings.data.runsThisMonth, limit: settings.data.monthlyRunLimit }
                : null
            }
          />
        ) : null}
        {runs.isPending ? (
          <LoadingState />
        ) : !selected ? (
          <EmptyState icon={Sparkles} title="No answers yet">
            Pick a question above. Answers are built from this game’s profile, player feedback and
            latest audit, and saved here.
          </EmptyState>
        ) : (
          <Answer run={selected} project={project} />
        )}
      </div>
      <div className="space-y-4">
        <GameProfilePanel project={project} />
        {runs.data && runs.data.length > 1 ? (
          <Panel title="Earlier answers" bodyClassName="p-0">
            <ul className="divide-y divide-line">
              {runs.data.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(run.id)}
                    aria-current={run.id === selected?.id ? 'true' : undefined}
                    className={cn(
                      'block w-full px-4 py-2.5 text-left hover:bg-surface-2',
                      run.id === selected?.id && 'bg-surface-2',
                    )}
                  >
                    <p className="truncate text-sm text-fg">
                      {run.output?.headline ?? taskLabel(run.task)}
                    </p>
                    <p className="text-2xs text-fg-3">
                      {taskLabel(run.task)} · {timeAgo(run.createdAt)}
                      {run.status === 'FAILED' ? ' · failed' : ''}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}

function AskPanel({
  project,
  onStarted,
  demo,
  usage,
}: {
  project: ProjectDto;
  onStarted: (id: string) => void;
  demo: boolean;
  usage: { used: number; limit: number } | null;
}) {
  const { org, csrfToken, href } = useOrg();
  const queryClient = useQueryClient();
  const feedback = useFeedback(org.id, project.id);
  const [question, setQuestion] = useState('');
  const start = useMutation({
    mutationFn: (body: { task: AssistantTaskDto; question?: string }) =>
      apiFetch<{ run: AssistantRunDto }>(`/orgs/${org.id}/projects/${project.id}/assistant/runs`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: async ({ run }) => {
      onStarted(run.id);
      setQuestion('');
      await queryClient.invalidateQueries({ queryKey: keys.assistantRuns(org.id, project.id) });
      await queryClient.invalidateQueries({ queryKey: keys.assistantSettings(org.id) });
    },
  });
  const noFeedback = feedback.data?.total === 0;

  function onAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question.trim().length >= 3) {
      start.mutate({ task: 'QUESTION', question: question.trim() });
    }
  }

  return (
    <Panel
      title="Ask the assistant"
      actions={
        <>
          {demo ? <DemoDataBadge label="Demo answers" /> : null}
          {usage ? (
            <span className="text-2xs text-fg-3 tabular-nums">
              {usage.used}/{usage.limit} this month
            </span>
          ) : null}
        </>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {TASKS.map(({ task, label, description, icon: Icon }) => (
          <button
            key={task}
            type="button"
            disabled={start.isPending}
            onClick={() => start.mutate({ task })}
            className="flex gap-3 rounded-md bg-bg-subtle p-3 text-left hairline transition-colors hover:bg-surface-2 disabled:opacity-60"
          >
            <Icon className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm text-fg">{label}</span>
              <span className="block text-xs text-fg-3">{description}</span>
            </span>
          </button>
        ))}
      </div>
      <form onSubmit={onAsk} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="assistant-question" className="sr-only">
          Your question
        </label>
        <Input
          id="assistant-question"
          value={question}
          maxLength={1000}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Or ask anything about this game…"
        />
        <Button type="submit" disabled={start.isPending || question.trim().length < 3}>
          {start.isPending ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <MessageCircleQuestion aria-hidden />
          )}
          Ask
        </Button>
      </form>
      <FormError message={start.error instanceof ApiError ? start.error.body.message : null} />
      {noFeedback ? (
        <p className="mt-2 text-xs text-fg-3">
          Tip: answers get much better with player feedback.{' '}
          <Link
            href={href(`/experiences/${project.id}?tab=feedback`)}
            className="text-fg underline underline-offset-4"
          >
            Add some
          </Link>
          .
        </p>
      ) : null}
    </Panel>
  );
}

const EVIDENCE_LABEL: Record<EvidenceRefDto['kind'], string> = {
  profile: 'Profile',
  feedback: 'Player',
  finding: 'Finding',
  audit: 'Audit',
  previous_plan: 'Earlier plan',
};

function EvidenceChip({ evidence }: { evidence: EvidenceRefDto }) {
  return (
    <span
      title={evidence.label}
      className="inline-flex max-w-full items-center gap-1 rounded-sm bg-surface-3 px-1.5 py-0.5 text-2xs text-fg-2 hairline"
    >
      <span className="text-fg-3">{EVIDENCE_LABEL[evidence.kind]}</span>
      <span className="truncate">{evidence.label}</span>
    </span>
  );
}

function Answer({ run, project }: { run: AssistantRunDto; project: ProjectDto }) {
  const { org, csrfToken, can } = useOrg();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const rate = useMutation({
    mutationFn: (rating: 1 | -1 | null) =>
      apiFetch(`/orgs/${org.id}/projects/${project.id}/assistant/runs/${run.id}/rating`, {
        method: 'PUT',
        body: { rating },
        csrfToken,
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: keys.assistantRuns(org.id, project.id) }),
  });

  if (run.status === 'QUEUED' || run.status === 'RUNNING') {
    return (
      <Panel title={taskLabel(run.task)}>
        <LoadingState label="Reading your game’s data and writing an answer. This takes up to a minute." />
      </Panel>
    );
  }
  if (run.status !== 'SUCCEEDED' || !run.output) {
    return (
      <ErrorState title="The assistant could not answer">
        {run.errorMessage ?? 'Something went wrong. Try again.'}
      </ErrorState>
    );
  }
  const output = run.output;
  const used = run.inputSummary;

  return (
    <article className="rounded-lg bg-surface hairline shadow-panel">
      <header className="space-y-2 border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-3">
          <span>{taskLabel(run.task)}</span>
          <span>·</span>
          <span>{timeAgo(run.createdAt)}</span>
          {run.isMock ? <DemoDataBadge label="Demo answer" /> : null}
        </div>
        {run.question ? <p className="text-sm text-fg-2">“{run.question}”</p> : null}
        <h2 className="text-base font-medium text-fg">{output.headline}</h2>
        <p className="text-sm text-fg-2">{output.summary}</p>
      </header>
      <div className="space-y-5 p-4">
        {output.sections.map((section, sectionIndex) => (
          <section key={sectionIndex}>
            <h3 className="mb-2 font-mono text-2xs tracking-[0.12em] text-fg-3 uppercase">
              {section.heading}
            </h3>
            <ol className="space-y-3">
              {section.items.map((item, itemIndex) => (
                <li key={itemIndex} className="rounded-md bg-bg-subtle p-3 hairline">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-medium text-fg">{item.title}</p>
                    <span className="flex gap-1">
                      {item.impact ? <Tag>{item.impact} impact</Tag> : null}
                      {item.effort ? <Tag>{item.effort} effort</Tag> : null}
                    </span>
                  </div>
                  <p className="mt-1 text-sm whitespace-pre-line text-fg-2">{item.detail}</p>
                  <p className="mt-1 text-xs text-fg-3">Why: {item.why}</p>
                  {item.evidence.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {item.evidence.map((evidence, index) => (
                        <EvidenceChip key={`${evidence.kind}-${index}`} evidence={evidence} />
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-2xs text-fg-3">General advice, not from your data.</p>
                  )}
                </li>
              ))}
            </ol>
          </section>
        ))}
        {output.playerMessage ? (
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-mono text-2xs tracking-[0.12em] text-fg-3 uppercase">
                For players
              </h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(output.playerMessage ?? '').then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  });
                }}
              >
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <p className="rounded-md bg-bg-subtle p-3 text-sm whitespace-pre-line text-fg hairline">
              {output.playerMessage}
            </p>
          </section>
        ) : null}
        {output.dataGaps.length > 0 ? (
          <section>
            <h3 className="mb-1 font-mono text-2xs tracking-[0.12em] text-fg-3 uppercase">
              Would answer better with
            </h3>
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-fg-3">
              {output.dataGaps.map((gap, index) => (
                <li key={index}>{gap}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <footer className="flex flex-col gap-2 border-t border-line px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-2xs text-fg-3">
          {used
            ? `Based on ${used.feedbackItems} feedback ${used.feedbackItems === 1 ? 'comment' : 'comments'}, ${used.openFindings} open ${used.openFindings === 1 ? 'finding' : 'findings'}${used.hasProfile ? ', your game profile' : ''}${used.hasAudit ? ' and the latest audit' : ''}.`
            : null}{' '}
          Suggestions only; nothing in your game was changed.
        </p>
        {can('assistant.run') ? (
          <span className="flex shrink-0 items-center gap-1">
            <span className="text-2xs text-fg-3">Useful?</span>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Useful"
              aria-pressed={run.rating === 1}
              className={run.rating === 1 ? 'text-ok' : undefined}
              onClick={() => rate.mutate(run.rating === 1 ? null : 1)}
            >
              <ThumbsUp aria-hidden />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Not useful"
              aria-pressed={run.rating === -1}
              className={run.rating === -1 ? 'text-danger' : undefined}
              onClick={() => rate.mutate(run.rating === -1 ? null : -1)}
            >
              <ThumbsDown aria-hidden />
            </Button>
          </span>
        ) : null}
      </footer>
    </article>
  );
}

const CADENCES: { value: UpdateCadenceDto; label: string }[] = [
  { value: 'WEEKLY', label: 'Every week' },
  { value: 'BIWEEKLY', label: 'Every two weeks' },
  { value: 'MONTHLY', label: 'Every month' },
  { value: 'IRREGULAR', label: 'When it’s ready' },
];

export function GameProfilePanel({ project }: { project: ProjectDto }) {
  const { org, can } = useOrg();
  const profile = useGameProfile(org.id, project.id);
  const [editing, setEditing] = useState(false);
  const empty = profile.data && !profile.data.updatedAt;
  const editable = can('game_profile.update');

  return (
    <Panel
      title="About this game"
      description="The assistant uses this to fit its suggestions."
      actions={
        editable && profile.data && !editing && !empty ? (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
        ) : null
      }
    >
      {!profile.data ? (
        <LoadingState />
      ) : editing || (empty && editable) ? (
        <ProfileForm project={project} profile={profile.data} onDone={() => setEditing(false)} />
      ) : empty ? (
        <p className="text-sm text-fg-3">Not filled in yet.</p>
      ) : (
        <dl className="space-y-2 text-sm">
          {(
            [
              ['Genre', profile.data.genre],
              ['Players', profile.data.audience],
              ['Core loop', profile.data.coreLoop],
              ['Goals', profile.data.goals],
              ['Monetization', profile.data.monetizationNotes],
              [
                'Updates',
                CADENCES.find((c) => c.value === profile.data.updateCadence)?.label ?? null,
              ],
              ['Next update', profile.data.nextUpdateAt],
            ] as const
          )
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt className="text-2xs text-fg-3">{label}</dt>
                <dd className="whitespace-pre-line text-fg-2">{value}</dd>
              </div>
            ))}
        </dl>
      )}
    </Panel>
  );
}

function ProfileForm({
  project,
  profile,
  onDone,
}: {
  project: ProjectDto;
  profile: GameProfileDto;
  onDone: () => void;
}) {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: GameProfileInput) =>
      apiFetch<{ profile: GameProfileDto }>(`/orgs/${org.id}/projects/${project.id}/profile`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSuccess: ({ profile: saved }) => {
      queryClient.setQueryData(keys.profile(org.id, project.id), saved);
      onDone();
    },
  });
  const error = save.error instanceof ApiError ? save.error.body : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const cadence = formText(form, 'updateCadence');
    const next = formText(form, 'nextUpdateAt');
    save.mutate({
      genre: formText(form, 'genre'),
      audience: formText(form, 'audience'),
      coreLoop: formText(form, 'coreLoop'),
      goals: formText(form, 'goals'),
      monetizationNotes: formText(form, 'monetizationNotes'),
      updateCadence: cadence ? (cadence as UpdateCadenceDto) : null,
      nextUpdateAt: next || null,
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field label="Genre" htmlFor="profile-genre">
        <Input
          id="profile-genre"
          name="genre"
          maxLength={100}
          defaultValue={profile.genre ?? ''}
          placeholder="Tycoon, obby, simulator…"
        />
      </Field>
      <Field label="Who plays it" htmlFor="profile-audience">
        <Input
          id="profile-audience"
          name="audience"
          maxLength={300}
          defaultValue={profile.audience ?? ''}
          placeholder="Ages 9 to 13, mostly mobile"
        />
      </Field>
      <Field label="What players do" htmlFor="profile-loop">
        <Textarea
          id="profile-loop"
          name="coreLoop"
          rows={2}
          maxLength={1000}
          defaultValue={profile.coreLoop ?? ''}
          placeholder="Hatch pets, train them, battle friends"
        />
      </Field>
      <Field label="What you want next" htmlFor="profile-goals">
        <Textarea
          id="profile-goals"
          name="goals"
          rows={2}
          maxLength={1000}
          defaultValue={profile.goals ?? ''}
          placeholder="More players coming back on day 2"
        />
      </Field>
      <Field label="How it makes money" htmlFor="profile-money">
        <Textarea
          id="profile-money"
          name="monetizationNotes"
          rows={2}
          maxLength={1000}
          defaultValue={profile.monetizationNotes ?? ''}
          placeholder="2x speed pass, egg packs"
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Updates" htmlFor="profile-cadence">
          <select
            id="profile-cadence"
            name="updateCadence"
            defaultValue={profile.updateCadence ?? ''}
            className="h-9 w-full rounded-md bg-bg-subtle px-2 text-sm text-fg hairline"
          >
            <option value="">Not set</option>
            {CADENCES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Next update" htmlFor="profile-next">
          <Input
            id="profile-next"
            name="nextUpdateAt"
            type="date"
            defaultValue={profile.nextUpdateAt ?? ''}
          />
        </Field>
      </div>
      <FormError message={error?.message ?? null} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Save
        </Button>
        {profile.updatedAt ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
