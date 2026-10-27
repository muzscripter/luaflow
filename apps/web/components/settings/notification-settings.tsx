'use client';

import type { NotificationPrefsDto } from '@luaflow/contracts';
import { useOrg } from '@/components/app/org-context';
import { FormError } from '@/components/app/form-error';
import { LoadingState } from '@/components/states';
import { Panel } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { usePreferences, useUpdatePreferences } from '@/lib/library';

const OPTIONS: { key: keyof NotificationPrefsDto; label: string; description: string }[] = [
  {
    key: 'approvals',
    label: 'Something is waiting for my approval',
    description: 'Tasks, plans and updates an agent or the assistant proposed.',
  },
  {
    key: 'agentResults',
    label: 'A scheduled agent found something',
    description: 'Only runs that end with findings or proposals, not quiet ones.',
  },
  {
    key: 'gameAlerts',
    label: 'Game alerts',
    description: 'Roblox analytics alerts sent to your studio, such as a crash rate spike.',
  },
  {
    key: 'weeklyDigest',
    label: 'Weekly studio summary',
    description: 'Monday morning: releases, open tasks and how your games did last week.',
  },
  {
    key: 'productNews',
    label: 'ShipLua announcements',
    description: 'New features and changes to ShipLua itself. A few times a month at most.',
  },
];

/** What this member wants to hear about from this studio. Saved per studio, per person. */
export function NotificationSettings() {
  const { org, csrfToken } = useOrg();
  const preferences = usePreferences(org.id);
  const update = useUpdatePreferences(org.id, csrfToken);
  const data = preferences.data;
  return (
    <Panel
      title="Email notifications"
      description="For you only, in this studio. Each change saves right away."
    >
      {!data ? (
        <LoadingState />
      ) : (
        <div className="space-y-4">
          {data.emailDelivery === 'off' ? (
            <p className="rounded-md bg-bg-subtle px-3 py-2 text-xs text-fg-2 hairline">
              ShipLua does not send these emails yet. Your choices are saved now and used as soon as
              it does.
            </p>
          ) : null}
          <fieldset className="space-y-3.5" disabled={update.isPending}>
            <legend className="sr-only">Email me when</legend>
            {OPTIONS.map((option) => (
              <label key={option.key} className="flex cursor-pointer gap-3">
                <input
                  type="checkbox"
                  checked={data.notifications[option.key]}
                  onChange={(event) =>
                    update.mutate({ notifications: { [option.key]: event.target.checked } })
                  }
                  className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
                />
                <span>
                  <span className="block text-sm text-fg">{option.label}</span>
                  <span className="block text-xs text-fg-3">{option.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <FormError
            message={
              update.error
                ? update.error instanceof ApiError
                  ? update.error.message
                  : 'Your change was not saved. Try again.'
                : null
            }
          />
        </div>
      )}
    </Panel>
  );
}
