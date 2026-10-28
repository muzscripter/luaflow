'use client';

import {
  AGENT_READ_TOOLS,
  type AgentReadTool,
  type AgentScheduleDto,
  type AgentTemplateDto,
} from '@luaflow/contracts';
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { useAgentMutations } from '@/lib/agents';
import { cn } from '@/lib/cn';
import { useProjects } from '@/lib/queries';
import { SCHEDULE_LABEL, TEMPLATES, templateOf } from './labels';
import { groupedReadTools } from './specialist-toolkits';

const STEPS = [
  'What should it do?',
  'Where does it look?',
  'What may it read?',
  'When does it run?',
];
const SCHEDULES: AgentScheduleDto[] = ['NONE', 'HOURLY', 'DAILY', 'WEEKLY'];

interface Draft {
  template: AgentTemplateDto;
  name: string;
  projectId: string;
  instructions: string;
  reads: AgentReadTool[];
  canPropose: boolean;
  schedule: AgentScheduleDto;
}

const start = (): Draft => ({
  template: 'STUDIO_WATCHER',
  name: TEMPLATES[0]!.defaults.name,
  projectId: '',
  instructions: '',
  reads: TEMPLATES[0]!.defaults.reads,
  canPropose: false,
  schedule: TEMPLATES[0]!.defaults.schedule,
});

/**
 * Creates an agent in four short questions, one screen each, then a review. Every answer maps
 * to a field the server validates again; the questionnaire only makes the choices legible.
 */
export function AgentCreator({
  trigger,
  onCreated,
}: {
  trigger?: ReactNode;
  onCreated?: (id: string) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const projects = useProjects(org.id);
  const { createAgent } = useAgentMutations(org.id, csrfToken);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(start);
  const [error, setError] = useState<string | null>(null);
  if (!can('agent.manage')) return null;
  const mayPropose = can('task.write');
  const template = templateOf(draft.template);
  const last = step === STEPS.length - 1;

  function pickTemplate(next: AgentTemplateDto) {
    const chosen = templateOf(next);
    setDraft((d) => ({
      ...d,
      template: next,
      name: d.name === template.defaults.name || d.name === '' ? chosen.defaults.name : d.name,
      reads: chosen.defaults.reads,
      schedule: chosen.defaults.schedule,
    }));
  }

  function toggleRead(name: AgentReadTool) {
    setDraft((d) => ({
      ...d,
      reads: d.reads.includes(name) ? d.reads.filter((r) => r !== name) : [...d.reads, name],
    }));
  }

  function valid(): string | null {
    if (step === 1 && draft.name.trim().length === 0) return 'Give the agent a name.';
    if (step === 1 && draft.template === 'CUSTOM' && draft.instructions.trim().length === 0)
      return 'Write what it should do.';
    if (step === 2 && draft.reads.length === 0) return 'Pick at least one thing it may read.';
    return null;
  }

  async function next() {
    const problem = valid();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    if (!last) {
      setStep(step + 1);
      return;
    }
    try {
      const { agent } = await createAgent.mutateAsync({
        name: draft.name.trim(),
        template: draft.template,
        projectId: draft.projectId || null,
        instructions: draft.instructions.trim(),
        reads: draft.reads,
        canPropose: draft.canPropose,
        schedule: draft.schedule,
      });
      setOpen(false);
      setStep(0);
      setDraft(start());
      onCreated?.(agent.id);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.body.details?.[0]?.message ?? caught.body.message)
          : 'The agent was not saved. Check your connection and try again.',
      );
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setError(null);
      }}
    >
      <Dialog.Trigger asChild>
        {trigger ?? (
          <Button variant="primary">
            <Plus aria-hidden />
            New agent
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[8vh] left-1/2 z-50 max-h-[86dvh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-y-auto rounded-lg bg-surface shadow-pop hairline">
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <p className="text-2xs text-fg-3">
                Step {step + 1} of {STEPS.length}
              </p>
              <Dialog.Title className="mt-0.5 text-base font-semibold tracking-tight">
                {STEPS[step]}
              </Dialog.Title>
              <Dialog.Description className="sr-only">
                Set up an agent that reads your studio and proposes work for a person to approve.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <div aria-hidden className="flex gap-1 px-5 pt-4">
            {STEPS.map((label, index) => (
              <span
                key={label}
                className={cn('h-0.5 flex-1 rounded-full', index <= step ? 'bg-accent' : 'bg-line')}
              />
            ))}
          </div>

          <div className="space-y-4 px-5 py-5">
            {step === 0 ? (
              <div role="radiogroup" aria-label="Template" className="grid gap-2 sm:grid-cols-2">
                {TEMPLATES.map((option) => {
                  const Icon = option.icon;
                  const selected = draft.template === option.template;
                  return (
                    <button
                      key={option.template}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => pickTemplate(option.template)}
                      className={cn(
                        'rounded-md bg-bg-subtle p-3.5 text-left hairline transition-colors hover:bg-surface-2',
                        selected && 'bg-surface-2 shadow-[inset_0_0_0_1px_var(--color-accent)]',
                      )}
                    >
                      <Icon aria-hidden className="size-4 text-fg-2" />
                      <p className="mt-2.5 text-sm font-medium text-fg">{option.label}</p>
                      <p className="mt-1 text-xs leading-5 text-fg-3">{option.pitch}</p>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {step === 1 ? (
              <>
                <Field label="Name" htmlFor="agent-name">
                  <Input
                    id="agent-name"
                    value={draft.name}
                    maxLength={100}
                    autoFocus
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    placeholder={template.defaults.name || 'Friday checker'}
                  />
                </Field>
                <Field
                  label="Experience"
                  htmlFor="agent-project"
                  hint="One experience keeps it focused; the whole studio sees everything."
                >
                  <Select
                    id="agent-project"
                    value={draft.projectId}
                    onChange={(event) => setDraft({ ...draft, projectId: event.target.value })}
                  >
                    <option value="">The whole studio</option>
                    {(projects.data ?? [])
                      .filter((project) => project.status === 'ACTIVE')
                      .map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field
                  label={
                    draft.template === 'CUSTOM' ? 'What it should do' : 'Anything to keep in mind'
                  }
                  htmlFor="agent-instructions"
                  hint={
                    draft.template === 'CUSTOM'
                      ? 'Plain words. It can only read and propose; it cannot change the game.'
                      : 'Optional. For example which update matters most this month.'
                  }
                >
                  <Textarea
                    id="agent-instructions"
                    value={draft.instructions}
                    maxLength={2000}
                    className="font-sans text-sm leading-6"
                    onChange={(event) => setDraft({ ...draft, instructions: event.target.value })}
                    placeholder={
                      draft.template === 'CUSTOM'
                        ? 'Every Monday, list tasks nobody has touched in two weeks and say which update they block.'
                        : ''
                    }
                  />
                </Field>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <p className="text-xs text-fg-3">
                  One Brain orchestrator, deterministic specialist toolkits. Pick what this agent may
                  read — it still cannot change the game without approval.
                </p>
                <div className="space-y-3">
                  {groupedReadTools().map((group) => (
                    <section key={group.id} className="space-y-1.5">
                      <header className="px-0.5">
                        <h3 className="text-xs font-medium text-fg">{group.label}</h3>
                        <p className="text-2xs text-fg-3">{group.pitch}</p>
                      </header>
                      <ul className="space-y-1">
                        {group.tools.map((tool) => {
                          const checked = draft.reads.includes(tool.name);
                          return (
                            <li key={tool.name}>
                              <label className="flex cursor-pointer items-start gap-3 rounded-md bg-bg-subtle px-3 py-2 hairline transition-colors hover:bg-surface-2 focus-within:ring-2 focus-within:ring-accent focus-within:ring-inset">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleRead(tool.name)}
                                  className="mt-0.5 size-4 accent-[var(--color-accent)]"
                                />
                                <span className="min-w-0">
                                  <span className="block text-sm text-fg">{tool.label}</span>
                                  <span className="block text-xs text-fg-3">{tool.detail}</span>
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
                <label
                  className={cn(
                    'flex items-start gap-3 rounded-md px-3 py-2.5 hairline',
                    mayPropose ? 'cursor-pointer hover:bg-surface-2' : 'opacity-60',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={draft.canPropose}
                    disabled={!mayPropose}
                    onChange={(event) => setDraft({ ...draft, canPropose: event.target.checked })}
                    className="mt-0.5 size-4 accent-[var(--color-accent)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-fg">May propose tasks</span>
                    <span className="block text-xs text-fg-3">
                      Up to 4 per run. Each waits on the Tasks page until someone who can create
                      tasks accepts it. It can never create, edit or close anything itself.
                    </span>
                  </span>
                </label>
              </>
            ) : null}

            {step === 3 ? (
              <>
                <div role="radiogroup" aria-label="Schedule" className="grid gap-1.5">
                  {SCHEDULES.map((schedule) => {
                    const selected = draft.schedule === schedule;
                    return (
                      <button
                        key={schedule}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setDraft({ ...draft, schedule })}
                        className={cn(
                          'flex items-center justify-between rounded-md bg-bg-subtle px-3 py-2.5 text-left text-sm text-fg hairline hover:bg-surface-2',
                          selected && 'bg-surface-2 shadow-[inset_0_0_0_1px_var(--color-accent)]',
                        )}
                      >
                        {SCHEDULE_LABEL[schedule]}
                        {selected ? <Check aria-hidden className="size-4 text-accent" /> : null}
                      </button>
                    );
                  })}
                </div>
                {draft.template === 'AUDIT_ON_UPLOAD' ? (
                  <p className="text-xs text-fg-3">
                    It also runs after every code review of the experience it watches.
                  </p>
                ) : null}
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-md bg-bg-subtle p-3 text-xs hairline">
                  <dt className="text-fg-3">Name</dt>
                  <dd className="text-fg">{draft.name.trim() || template.defaults.name}</dd>
                  <dt className="text-fg-3">Acts for</dt>
                  <dd className="text-fg">You, with your role. Never more.</dd>
                  <dt className="text-fg-3">Reads</dt>
                  <dd className="text-fg">
                    {AGENT_READ_TOOLS.filter((t) => draft.reads.includes(t.name))
                      .map((t) => t.label)
                      .join(', ')}
                  </dd>
                  <dt className="text-fg-3">Proposes</dt>
                  <dd className="text-fg">
                    {draft.canPropose ? 'Tasks, for a person to accept' : 'Nothing'}
                  </dd>
                </dl>
              </>
            ) : null}
            <FormError message={error} />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
            <Button
              variant="ghost"
              disabled={step === 0 || createAgent.isPending}
              onClick={() => {
                setError(null);
                setStep(step - 1);
              }}
            >
              <ArrowLeft aria-hidden />
              Back
            </Button>
            <Button variant="primary" disabled={createAgent.isPending} onClick={() => void next()}>
              {createAgent.isPending ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : last ? (
                <Check aria-hidden />
              ) : null}
              {last ? 'Create agent' : 'Next'}
              {last ? null : <ArrowRight aria-hidden />}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
