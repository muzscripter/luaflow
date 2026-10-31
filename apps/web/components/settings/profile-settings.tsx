'use client';

import type { MembershipProfileDto, UserDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ResendButton } from '@/components/app/access-state';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { LabelValue, LabelValueList } from '@/components/ui/label-value';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { formText } from '@/lib/form';
import { keys, useMe } from '@/lib/queries';

/** The member's name and username everywhere, and their title in this studio. */
export function ProfileSettings() {
  const { org, csrfToken } = useOrg();
  const me = useMe();
  const queryClient = useQueryClient();
  const membershipKey = ['orgs', org.id, 'me', 'membership'];
  const membership = useQuery({
    queryKey: membershipKey,
    queryFn: async () =>
      (await apiFetch<{ membership: MembershipProfileDto }>(`/orgs/${org.id}/me/membership`))
        .membership,
  });
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async (input: {
      profile: { displayName?: string; username?: string | null } | null;
      title: string | null | undefined;
    }) => {
      if (input.profile) {
        await apiFetch<{ user: UserDto }>('/auth/profile', {
          method: 'PATCH',
          body: input.profile,
          csrfToken,
        });
      }
      if (input.title !== undefined) {
        await apiFetch(`/orgs/${org.id}/me/membership`, {
          method: 'PATCH',
          body: { title: input.title },
          csrfToken,
        });
      }
    },
    onSuccess: async () => {
      setSaved(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.me }),
        queryClient.invalidateQueries({ queryKey: membershipKey }),
        queryClient.invalidateQueries({ queryKey: keys.members(org.id) }),
      ]);
    },
  });
  const error = save.error instanceof ApiError ? save.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));
  const user = me.data?.user;

  // The studio title comes from a studio call, which the two-step gate can hold back or refuse.
  // Name, username and email are account data and must not wait on it.
  if (!user || membership.isLoading) {
    return (
      <Panel title="Profile">
        <LoadingState />
      </Panel>
    );
  }
  const title = membership.data?.title ?? null;
  const titleEditable = membership.data !== undefined;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const displayName = formText(form, 'displayName').trim();
    const username = formText(form, 'username').trim().toLowerCase();
    const nextTitle = formText(form, 'title').trim();
    const profile = {
      ...(displayName !== user.displayName ? { displayName } : {}),
      ...(username !== (user.username ?? '') ? { username: username || null } : {}),
    };
    save.mutate({
      profile: Object.keys(profile).length > 0 ? profile : null,
      title: titleEditable && nextTitle !== (title ?? '') ? nextTitle || null : undefined,
    });
  }

  return (
    <section id="profile" className="scroll-mt-16">
      <Panel title="Profile" description="Your teammates see these on the Team page and in tasks.">
        <form onSubmit={onSubmit} className="space-y-4">
          <FormError
            message={error && Object.keys(fieldErrors).length === 0 ? error.message : null}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="profile-name" error={fieldErrors.displayName}>
              <Input
                id="profile-name"
                name="displayName"
                defaultValue={user.displayName}
                required
                maxLength={100}
                autoComplete="name"
              />
            </Field>
            <Field
              label="Username"
              htmlFor="profile-username"
              hint="Optional. Lowercase letters, digits, dots, dashes or underscores."
              error={fieldErrors.username}
            >
              <Input
                id="profile-username"
                name="username"
                defaultValue={user.username ?? ''}
                maxLength={32}
                autoComplete="username"
                spellCheck={false}
                className="font-mono text-xs"
              />
            </Field>
          </div>
          {titleEditable ? (
            <Field
              label={`Title in ${org.name}`}
              htmlFor="profile-title"
              hint="What you do here, such as Director, Scripter or Builder. Only this studio sees it."
              error={fieldErrors.title}
            >
              <Input
                id="profile-title"
                name="title"
                defaultValue={title ?? ''}
                maxLength={60}
                autoComplete="organization-title"
                className="sm:w-80"
              />
            </Field>
          ) : null}
          <LabelValueList>
            <LabelValue
              label="Email"
              note={
                user.emailVerified ? (
                  'Verified'
                ) : (
                  <>
                    Not verified yet
                    <ResendButton className="ml-2" />
                  </>
                )
              }
            >
              {user.email}
            </LabelValue>
            <LabelValue label="Member since">{formatDateTime(user.createdAt)}</LabelValue>
          </LabelValueList>
          <div className="flex items-center gap-3 pt-1">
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
      </Panel>
    </section>
  );
}
