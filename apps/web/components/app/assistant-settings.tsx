'use client';

import type { AssistantSettingsDto, AssistantSettingsInput } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { keys, useAssistantSettings } from '@/lib/queries';

/** Workspace switches for the assistant: on/off, what it may read, and a monthly cap. */
export function AssistantSettingsPanel() {
  const { org, can } = useOrg();
  const settings = useAssistantSettings(org.id);
  return (
    <Panel
      title="Assistant"
      description="What the assistant may read and how often it can be asked."
      actions={
        settings.data?.provider === 'mock' ? (
          <DemoDataBadge label="Demo answers" />
        ) : settings.data?.provider === 'anthropic' ? (
          <span className="font-mono text-2xs text-fg-3">{settings.data.model}</span>
        ) : null
      }
    >
      {!settings.data ? (
        <LoadingState />
      ) : can('assistant.configure') ? (
        <SettingsForm settings={settings.data} />
      ) : (
        <p className="text-sm text-fg-2">
          {settings.data.enabled ? 'On' : 'Off'} · {settings.data.runsThisMonth} of{' '}
          {settings.data.monthlyRunLimit} requests used this month. Owners and admins can change
          this.
        </p>
      )}
    </Panel>
  );
}

function Toggle({
  name,
  label,
  description,
  defaultChecked,
}: {
  name: string;
  label: string;
  description: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex cursor-pointer gap-3">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
      />
      <span>
        <span className="block text-sm text-fg">{label}</span>
        <span className="block text-xs text-fg-3">{description}</span>
      </span>
    </label>
  );
}

function SettingsForm({ settings }: { settings: AssistantSettingsDto }) {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: (body: AssistantSettingsInput) =>
      apiFetch<{ settings: AssistantSettingsDto }>(`/orgs/${org.id}/assistant/settings`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSuccess: ({ settings: updated }) => {
      queryClient.setQueryData(keys.assistantSettings(org.id), updated);
      setSaved(true);
    },
  });
  const error = save.error instanceof ApiError ? save.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    save.mutate({
      enabled: form.get('enabled') === 'on',
      shareFeedback: form.get('shareFeedback') === 'on',
      shareAuditFacts: form.get('shareAuditFacts') === 'on',
      monthlyRunLimit: Number(formText(form, 'monthlyRunLimit')),
      playerNoteStyle: formText(form, 'playerNoteStyle'),
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {settings.provider === 'off' ? (
        <p className="text-sm text-status-warn">
          No AI provider is configured on this server, so the assistant cannot answer yet.
        </p>
      ) : null}
      <Toggle
        name="enabled"
        label="Turn on the assistant"
        description="Members who can run code reviews or analyse data can ask it questions."
        defaultChecked={settings.enabled}
      />
      <Toggle
        name="shareFeedback"
        label="Let it read player feedback"
        description="Feedback text is sent to the AI provider with each request."
        defaultChecked={settings.shareFeedback}
      />
      <Toggle
        name="shareAuditFacts"
        label="Let it read code review results"
        description="Script counts, product and pass counts, and open finding titles. Never your script source."
        defaultChecked={settings.shareAuditFacts}
      />
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <Field
          label="Requests per month"
          htmlFor="assistant-limit"
          error={fieldErrors.monthlyRunLimit}
        >
          <Input
            id="assistant-limit"
            name="monthlyRunLimit"
            type="number"
            min={0}
            max={10000}
            required
            defaultValue={settings.monthlyRunLimit}
          />
        </Field>
        <Field label="Style for player update notes" htmlFor="assistant-style">
          <Input
            id="assistant-style"
            name="playerNoteStyle"
            maxLength={300}
            defaultValue={settings.playerNoteStyle ?? ''}
            placeholder="Short and hype, with emojis"
          />
        </Field>
      </div>
      <p className="text-xs text-fg-3">
        {settings.runsThisMonth} used this month. Each request is one call to the AI provider.
      </p>
      <FormError message={error && Object.keys(fieldErrors).length === 0 ? error.message : null} />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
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
