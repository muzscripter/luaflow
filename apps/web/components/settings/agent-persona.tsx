'use client';

import type { AgentPersonaDto, AgentToneDto } from '@luaflow/contracts';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { usePreferences, useUpdatePreferences } from '@/lib/library';
import { useProjects } from '@/lib/queries';

const TONES: { value: AgentToneDto; label: string; description: string }[] = [
  { value: 'UNDERSTANDING', label: 'Understanding', description: 'Very simple words, no jargon.' },
  { value: 'PROFESSIONAL', label: 'Professional', description: 'Short and direct. The default.' },
  { value: 'SCIENTIST', label: 'Scientist', description: 'Numbers, confidence and sources.' },
  { value: 'LEARNING', label: 'Learning', description: 'The answer, then why, step by step.' },
];

/**
 * "Your agent": what the member calls the assistant in this studio, how it answers and which
 * experience it assumes. Only this member sees it; it changes how answers read, not what the
 * assistant is allowed to do.
 */
export function AgentPersona() {
  const { org } = useOrg();
  const preferences = usePreferences(org.id);
  return (
    <Panel
      title="Your agent"
      description="Make the assistant yours in this studio. It still can't change anything without your approval."
    >
      {preferences.data ? <PersonaForm agent={preferences.data.agent} /> : <LoadingState />}
    </Panel>
  );
}

function PersonaForm({ agent }: { agent: AgentPersonaDto }) {
  const { org, csrfToken } = useOrg();
  const projects = useProjects(org.id);
  const update = useUpdatePreferences(org.id, csrfToken);
  const [tone, setTone] = useState<AgentToneDto>(agent.tone);
  const [saved, setSaved] = useState(false);
  const error = update.error instanceof ApiError ? update.error.body : null;
  const fieldErrors = Object.fromEntries(
    (error?.details ?? []).map((d) => [d.path.replace(/^agent\./, ''), d.message]),
  );
  const active = (projects.data ?? []).filter((project) => project.status === 'ACTIVE');

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    update.mutate(
      {
        agent: {
          name: formText(form, 'name'),
          instructions: formText(form, 'instructions'),
          tone,
          projectId: formText(form, 'projectId') || null,
        },
      },
      { onSuccess: () => setSaved(true) },
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormError message={error && Object.keys(fieldErrors).length === 0 ? error.message : null} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Name"
          htmlFor="agent-name"
          hint="Optional. What you call your assistant."
          error={fieldErrors.name}
        >
          <Input
            id="agent-name"
            name="name"
            defaultValue={agent.name ?? ''}
            maxLength={40}
            placeholder="shipLua"
          />
        </Field>
        <Field
          label="Default game"
          htmlFor="agent-project"
          hint="What it assumes you mean when you don't say."
          error={fieldErrors.projectId}
        >
          <Select
            id="agent-project"
            name="projectId"
            defaultValue={agent.project?.id ?? ''}
            disabled={projects.isPending}
          >
            <option value="">The whole studio</option>
            {active.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <fieldset>
        <legend className="text-xs font-medium text-fg-2">Answer style</legend>
        <p className="mt-0.5 text-xs text-fg-3">
          Only changes the wording. The data, sources and what it may do stay the same.
        </p>
        <div role="radiogroup" className="mt-1.5 grid gap-2 sm:grid-cols-2">
          {TONES.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={tone === option.value}
              onClick={() => setTone(option.value)}
              className={cn(
                'rounded-md bg-bg-subtle p-3 text-left hairline hover:bg-surface-2',
                tone === option.value && 'bg-surface-2 shadow-[inset_0_0_0_1px_var(--color-brand)]',
              )}
            >
              <span className="block text-sm text-fg">{option.label}</span>
              <span className="mt-0.5 block text-xs text-fg-3">{option.description}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <Field
        label="Things it should know about you"
        htmlFor="agent-instructions"
        hint="For example: “I script, so show Luau. Our updates ship on Fridays.” Up to 1000 characters."
        error={fieldErrors.instructions}
      >
        <Textarea
          id="agent-instructions"
          name="instructions"
          defaultValue={agent.instructions ?? ''}
          maxLength={1000}
          rows={4}
          className="font-sans text-sm"
        />
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={update.isPending}>
          {update.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Save
        </Button>
        {saved ? (
          <span role="status" className="text-xs text-ok">
            Saved
          </span>
        ) : null}
      </div>
    </form>
  );
}
