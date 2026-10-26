'use client';

import type { InvitationDto, MemberDto, OrgRoleDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { keys, useInvitations, useMe, useMembers } from '@/lib/queries';
import { formText } from '@/lib/form';

const ROLES: { role: OrgRoleDto; label: string; description: string }[] = [
  {
    role: 'OWNER',
    label: 'Owner',
    description: 'Everything, including billing and deleting the workspace.',
  },
  { role: 'ADMIN', label: 'Admin', description: 'Manage members, experiences and connections.' },
  { role: 'DEVELOPER', label: 'Developer', description: 'Run audits and triage findings.' },
  {
    role: 'ANALYST',
    label: 'Analyst',
    description: 'View everything and decide on recommendations.',
  },
  { role: 'VIEWER', label: 'Viewer', description: 'Read-only access.' },
];

const label = (role: OrgRoleDto) => ROLES.find((r) => r.role === role)?.label ?? role;

export default function TeamPage() {
  const { org, can } = useOrg();
  const members = useMembers(org.id);
  return (
    <>
      <PageHeader
        title="Team"
        description="Who can access this workspace and what each person can do."
      />
      <PageBody className="space-y-6">
        {can('member.invite') ? <InviteForm /> : null}
        <Panel title="Members" bodyClassName="p-0">
          <QueryState query={members} loading={<LoadingState />}>
            {(items) => (
              <ul className="divide-y divide-line">
                {items.map((member) => (
                  <MemberRow key={member.membershipId} member={member} />
                ))}
              </ul>
            )}
          </QueryState>
        </Panel>
        {can('member.invite') ? <PendingInvitations /> : null}
        <Panel title="Roles">
          <dl className="grid gap-3 sm:grid-cols-2">
            {ROLES.map((role) => (
              <div key={role.role}>
                <dt className="text-sm text-fg">{role.label}</dt>
                <dd className="text-xs text-fg-3">{role.description}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </PageBody>
    </>
  );
}

function MemberRow({ member }: { member: MemberDto }) {
  const { org, csrfToken, can } = useOrg();
  const me = useMe();
  const queryClient = useQueryClient();
  const self = me.data?.user.id === member.userId;
  const change = useMutation({
    mutationFn: (role: OrgRoleDto) =>
      apiFetch(`/orgs/${org.id}/members/${member.membershipId}`, {
        method: 'PATCH',
        body: { role },
        csrfToken,
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.members(org.id) }),
  });
  const remove = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org.id}/members/${member.membershipId}`, { method: 'DELETE', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.members(org.id) }),
  });
  const error = change.error ?? remove.error;
  const editable = can('member.change_role') && !self;

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs text-fg-2 hairline">
          {member.displayName.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm text-fg">
            {member.displayName}
            {self ? <span className="text-fg-3"> (you)</span> : null}
          </p>
          <p className="truncate text-xs text-fg-3">
            {member.email} · joined {timeAgo(member.joinedAt)}
          </p>
          {error ? (
            <p role="alert" className="mt-1 text-xs text-danger">
              {error instanceof ApiError ? error.body.message : 'Something went wrong.'}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-2 pl-11 sm:pl-0">
        {editable ? (
          <select
            aria-label={`Role for ${member.displayName}`}
            value={member.role}
            disabled={change.isPending}
            onChange={(event) => change.mutate(event.target.value as OrgRoleDto)}
            className="h-7 rounded-md bg-bg-subtle px-2 text-xs text-fg hairline"
          >
            {ROLES.map((role) => (
              <option key={role.role} value={role.role}>
                {role.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-xs text-fg-2">{label(member.role)}</span>
        )}
        {can('member.remove') && !self ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Remove ${member.displayName} from the workspace?`)) {
                remove.mutate();
              }
            }}
          >
            Remove
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function InviteForm() {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [sent, setSent] = useState<InvitationDto | null>(null);
  const invite = useMutation({
    mutationFn: (body: { email: string; role: OrgRoleDto }) =>
      apiFetch<{ invitation: InvitationDto }>(`/orgs/${org.id}/invitations`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: async ({ invitation }) => {
      setSent(invitation);
      await queryClient.invalidateQueries({ queryKey: keys.invitations(org.id) });
    },
  });
  const error = invite.error instanceof ApiError ? invite.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSent(null);
    const form = new FormData(event.currentTarget);
    invite.mutate({ email: formText(form, 'email'), role: formText(form, 'role') as OrgRoleDto });
    event.currentTarget.reset();
  }

  return (
    <Panel title="Invite someone">
      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_160px_auto] sm:items-end">
        <Field label="Email" htmlFor="invite-email" error={fieldErrors.email}>
          <Input
            id="invite-email"
            name="email"
            type="email"
            required
            placeholder="teammate@studio.com"
          />
        </Field>
        <Field label="Role" htmlFor="invite-role">
          <select
            id="invite-role"
            name="role"
            defaultValue="DEVELOPER"
            className="h-9 w-full rounded-md bg-bg-subtle px-2 text-sm text-fg hairline"
          >
            {ROLES.filter((r) => r.role !== 'OWNER').map((role) => (
              <option key={role.role} value={role.role}>
                {role.label}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" variant="primary" className="h-9" disabled={invite.isPending}>
          {invite.isPending ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <UserPlus aria-hidden />
          )}
          Invite
        </Button>
      </form>
      <div className="mt-3">
        <FormError
          message={error && Object.keys(fieldErrors).length === 0 ? error.message : null}
        />
        {sent ? (
          <p role="status" className="text-xs text-ok">
            Invitation created for {sent.email}. It expires {timeAgo(sent.expiresAt)}.
          </p>
        ) : null}
      </div>
    </Panel>
  );
}

function PendingInvitations() {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const invitations = useInvitations(org.id, true);
  const revoke = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/orgs/${org.id}/invitations/${id}`, { method: 'DELETE', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.invitations(org.id) }),
  });
  if (!invitations.data || invitations.data.length === 0) {
    return null;
  }
  return (
    <Panel title="Pending invitations" bodyClassName="p-0">
      <ul className="divide-y divide-line">
        {invitations.data.map((invitation) => (
          <li key={invitation.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-fg">{invitation.email}</p>
              <p className="text-xs text-fg-3">
                {label(invitation.role)} · expires {timeAgo(invitation.expiresAt)}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate(invitation.id)}
            >
              Revoke
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
