'use client';

import type {
  InvitationDto,
  InviteLinkCreatedDto,
  InviteLinkDto,
  MemberDto,
  OrgRoleDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Loader2, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { GameAccessMenu } from '@/components/app/game-access';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Field, Input, Select } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { plural, timeAgo } from '@/lib/format';
import { keys, useInvitations, useMe, useMembers } from '@/lib/queries';
import { formText } from '@/lib/form';
import { ROLES, roleLabel } from '@/lib/roles';
import { useConfirm } from '@/components/ui/confirm-dialog';

const label = roleLabel;

export default function TeamPage() {
  const { org, can } = useOrg();
  const members = useMembers(org.id);
  return (
    <>
      <PageHeader
        title="Team"
        help={{
          title: 'Team',
          body: 'Each role sees and changes only what it should. Invites are links you send, not a shared password.',
          href: '/docs/data-handling',
        }}
        description="Who can access this studio, what each person can do, and which games they can open."
      />
      <PageBody className="space-y-6">
        {can('member.invite') ? <InviteForm /> : null}
        {can('member.invite') ? <InviteLinks /> : null}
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
  const confirm = useConfirm();
  const { org, csrfToken, can, href } = useOrg();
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
            <Link href={href(`/team/${member.userId}`)} className="hover:underline">
              {member.displayName}
            </Link>
            {self ? <span className="text-fg-3"> (you)</span> : null}
            {member.title ? <span className="text-fg-3"> · {member.title}</span> : null}
          </p>
          <p className="truncate text-xs text-fg-3">
            {member.username ? `@${member.username} · ` : ''}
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
          <Select
            aria-label={`Role for ${member.displayName}`}
            value={member.role}
            disabled={change.isPending}
            onChange={(event) => change.mutate(event.target.value as OrgRoleDto)}
            className="w-fit [&_.field-select]:h-7 [&_.field-select]:w-auto [&_.field-select]:px-2 [&_.field-select]:text-xs"
          >
            {ROLES.map((role) => (
              <option key={role.role} value={role.role}>
                {role.label}
              </option>
            ))}
          </Select>
        ) : (
          <span className="text-xs text-fg-2">{label(member.role)}</span>
        )}
        <GameAccessMenu userId={member.userId} role={member.role} name={member.displayName} />
        {can('member.remove') && !self ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => {
              void confirm({
                title: `Remove ${member.displayName} from the studio?`,
                confirmLabel: 'Remove',
                tone: 'danger',
              }).then((ok) => {
                if (ok) remove.mutate();
              });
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
          <Select id="invite-role" name="role" defaultValue="DEVELOPER">
            {ROLES.filter((r) => r.role !== 'OWNER').map((role) => (
              <option key={role.role} value={role.role}>
                {role.label}
              </option>
            ))}
          </Select>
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

const inviteLinksKey = (orgId: string) => ['orgs', orgId, 'invite-links'] as const;

/** Shareable links for people whose email you do not have, such as a Discord contact. */
function InviteLinks() {
  const { org, role: myRole, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<InviteLinkCreatedDto | null>(null);
  const links = useQuery({
    queryKey: inviteLinksKey(org.id),
    queryFn: async () =>
      (await apiFetch<{ items: InviteLinkDto[] }>(`/orgs/${org.id}/invite-links`)).items,
  });
  const create = useMutation({
    mutationFn: (body: { role: OrgRoleDto; expiresInDays: number; maxUses: number | null }) =>
      apiFetch<InviteLinkCreatedDto>(`/orgs/${org.id}/invite-links`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: async (result) => {
      setCreated(result);
      await queryClient.invalidateQueries({ queryKey: inviteLinksKey(org.id) });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/orgs/${org.id}/invite-links/${id}`, { method: 'DELETE', csrfToken }),
    onSuccess: async (_data, id) => {
      if (created?.link.id === id) setCreated(null);
      await queryClient.invalidateQueries({ queryKey: inviteLinksKey(org.id) });
    },
  });
  const error = create.error instanceof ApiError ? create.error.body.message : null;
  const myRank = ROLES.findIndex((r) => r.role === myRole);
  const grantable = ROLES.filter((r, index) => r.role !== 'OWNER' && index >= myRank);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const uses = formText(form, 'maxUses');
    create.mutate({
      role: formText(form, 'role') as OrgRoleDto,
      expiresInDays: Number(formText(form, 'days')),
      maxUses: uses === '' ? null : Number(uses),
    });
  }

  return (
    <Panel title="Invite links">
      <p className="text-xs text-fg-3">
        Anyone with the link can join at the role you pick until it expires, runs out of uses or you
        revoke it. Send it privately.
      </p>
      <form
        onSubmit={onSubmit}
        className="mt-3 grid gap-3 sm:grid-cols-[160px_130px_130px_auto] sm:items-end"
      >
        <Field label="Role" htmlFor="link-role">
          <Select id="link-role" name="role" defaultValue="DEVELOPER">
            {grantable.map((r) => (
              <option key={r.role} value={r.role}>
                {r.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Expires after" htmlFor="link-days">
          <Select id="link-days" name="days" defaultValue="7">
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </Select>
        </Field>
        <Field label="Uses" htmlFor="link-uses">
          <Select id="link-uses" name="maxUses" defaultValue="1">
            <option value="1">1 person</option>
            <option value="5">5 people</option>
            <option value="25">25 people</option>
            <option value="">No limit</option>
          </Select>
        </Field>
        <Button type="submit" variant="secondary" className="h-9" disabled={create.isPending}>
          {create.isPending ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Link2 aria-hidden />
          )}
          Create link
        </Button>
      </form>
      <FormError message={error} />
      {created ? (
        <div className="mt-4 space-y-1.5">
          <p className="text-xs text-fg-2">
            Copy it now. shipLua keeps only a fingerprint of the link, so it is shown once.
          </p>
          <CopyBlock value={created.url} label="invite link" />
        </div>
      ) : null}
      {links.data && links.data.length > 0 ? (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {links.data.map((link) => {
            const usedUp = link.maxUses !== null && link.uses >= link.maxUses;
            return (
              <li key={link.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-fg">{label(link.role)}</p>
                  <p className="text-xs text-fg-3">
                    {usedUp
                      ? 'Used up'
                      : link.maxUses === null
                        ? `${plural(link.uses, 'person', 'people')} joined`
                        : `${link.uses} of ${link.maxUses} used`}
                    , expires {timeAgo(link.expiresAt)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(link.id)}
                >
                  Revoke
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Panel>
  );
}
