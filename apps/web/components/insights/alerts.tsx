'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { BellRing } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Field, Input } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { formText } from '@/lib/form';
import { useAnalyticsWebhook, useAnalyticsWebhookMutations } from '@/lib/insights';
import { InsightSection } from './metrics';

const OUTCOME: Record<string, string> = {
  recorded: 'Recorded',
  test: 'Test from Roblox',
  universe_mismatch: 'Ignored: a different experience',
};

/**
 * Roblox analytics alerts, delivered to shipLua by a webhook the member creates in Creator
 * Hub. Each delivery must carry Roblox's signature made with the secret saved here; anything else
 * is refused. Alerts are recorded, never acted on.
 */
export function AlertWebhook({ project }: { project: ProjectDto }) {
  const { org } = useOrg();
  const webhook = useAnalyticsWebhook(org.id, project.id);
  return (
    <InsightSection
      id="alerts"
      title="Roblox alerts"
      note="Get Roblox's analytics alerts for this experience in shipLua. They are recorded here and never change anything on their own."
    >
      <QueryState query={webhook} permission="read analytics">
        {(hook) => <Settings project={project} hook={hook} />}
      </QueryState>
    </InsightSection>
  );
}

function Settings({
  project,
  hook,
}: {
  project: ProjectDto;
  hook: ReturnType<typeof useAnalyticsWebhook>['data'];
}) {
  const { org, csrfToken, can } = useOrg();
  const { save, remove } = useAnalyticsWebhookMutations(org.id, project.id, csrfToken);
  const [changing, setChanging] = useState(false);
  const canManage = can('analytics.webhook.manage');
  const error = save.error ?? remove.error;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const secret = formText(new FormData(event.currentTarget), 'secret');
    save.mutate(secret, {
      onSuccess: () => {
        setChanging(false);
        (event.target as HTMLFormElement).reset();
      },
    });
  };
  const form = (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <Field
        label={hook ? 'New secret' : 'Webhook secret'}
        htmlFor="webhook-secret"
        hint="The same secret you type in Creator Hub. At least 16 characters. shipLua stores it encrypted and never shows it again."
        error={
          error instanceof ApiError
            ? (error.body.details?.find((d) => d.path === 'secret')?.message ?? undefined)
            : undefined
        }
      >
        <Input
          id="webhook-secret"
          name="secret"
          type="password"
          autoComplete="off"
          minLength={16}
          maxLength={200}
          required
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
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={save.isPending}>
          {hook ? 'Save new secret' : 'Create webhook address'}
        </Button>
        {hook ? (
          <Button size="sm" variant="ghost" onClick={() => setChanging(false)}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );

  if (!hook) {
    return (
      <div className="rounded-lg bg-surface p-4 hairline">
        <div className="flex gap-3">
          <BellRing aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-3" />
          <div className="min-w-0 flex-1 space-y-3 text-sm text-fg-2">
            <p>
              In Creator Hub, open Webhooks, pick a secret, and choose the analytics alert events.
              Enter that secret here to get the address to paste back into Creator Hub.
            </p>
            {canManage ? (
              form
            ) : (
              <p className="text-xs text-fg-3">An owner or admin can set this up.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg bg-surface p-4 hairline">
      <div>
        <p className="mb-1.5 text-xs font-medium text-fg-2">Webhook address for Creator Hub</p>
        <CopyBlock label="webhook address" value={hook.url} />
      </div>
      <p className="text-xs text-fg-3">
        Set up {timeAgo(hook.createdAt)}.{' '}
        {hook.lastReceivedAt
          ? `Last delivery ${timeAgo(hook.lastReceivedAt)}.`
          : 'Nothing delivered yet: send a test from Creator Hub.'}
      </p>
      {hook.recent.length > 0 ? (
        <ul className="divide-y divide-line rounded-md hairline">
          {hook.recent.map((event) => (
            <li key={event.id} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs">
              <span className="text-fg">{event.eventType}</span>
              <span className="text-fg-3">
                {OUTCOME[event.outcome] ?? event.outcome} · {formatDateTime(event.receivedAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {canManage ? (
        changing ? (
          form
        ) : (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setChanging(true)}>
              Change secret
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Turn off
            </Button>
          </div>
        )
      ) : null}
    </div>
  );
}
