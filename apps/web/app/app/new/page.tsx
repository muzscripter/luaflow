'use client';

import {
  AllowanceCount,
  UpgradeButton,
  useStudioAllowance,
} from '@/components/app/account-allowance';

import type { MyInvitationDto, OrgWithRole } from '@luaflow/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { startPath } from '@/lib/onboarding';
import { keys, useMe, useOrgs } from '@/lib/queries';
import { roleLabel } from '@/lib/roles';
import { slugify } from '@/lib/slug';

/**
 * Step 2 of 2: join the studio that invited you, or start your own. No plan or card is asked
 * for; a studio is free to create and billing comes later, from Settings.
 */
export default function NewStudioPage() {
  const me = useMe();
  const orgs = useOrgs();
  const router = useRouter();
  const hasOrgs = (orgs.data?.length ?? 0) > 0;
  const needsWelcome = me.data ? !me.data.user.onboarded && !hasOrgs : false;

  useEffect(() => {
    if (orgs.data && needsWelcome) router.replace('/app/welcome');
  }, [orgs.data, needsWelcome, router]);

  if (!orgs.data || !me.data || needsWelcome) {
    return <LoadingState />;
  }

  if (hasOrgs) {
    return (
      <OnboardingFrame
        aside={
          <Button asChild variant="ghost" size="sm">
            <Link href="/app">Cancel</Link>
          </Button>
        }
      >
        <h1 className="font-display text-2xl font-semibold tracking-tight">Create a new studio</h1>
        <p className="mt-2 text-sm text-fg-2">
          Usually your studio or group name. You can invite your team once you’re in.
        </p>
        <CreateStudioForm />
      </OnboardingFrame>
    );
  }

  return (
    <OnboardingFrame step="Step 2 of 2">
      <h1 className="font-display text-2xl font-semibold tracking-tight">
        Join your team or create a new one
      </h1>
      <p className="mt-2 text-sm text-fg-2">
        Get started by joining an existing studio or setting up your own.
      </p>
      <div className="mt-8 space-y-3">
        <Invites />
        <CreateCard />
      </div>
    </OnboardingFrame>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg bg-surface p-5 hairline">
      <h2 className="text-base font-semibold text-fg">{title}</h2>
      <div className="mt-1.5 text-sm leading-6 text-fg-2">{children}</div>
    </section>
  );
}

/** "Waiting for an invite?": invitations sent to your verified address, each one click away. */
function Invites() {
  const me = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [joining, setJoining] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const user = me.data?.user;
  const invites = useQuery({
    queryKey: ['invitations', 'mine'],
    queryFn: async () =>
      (await apiFetch<{ invitations: MyInvitationDto[] }>('/invitations/mine')).invitations,
    enabled: Boolean(user?.emailVerified),
  });

  async function join(invitation: MyInvitationDto) {
    setJoining(invitation.id);
    setError(null);
    try {
      const joined = await apiFetch<OrgWithRole>(`/invitations/mine/${invitation.id}/accept`, {
        method: 'POST',
        body: {},
        csrfToken: me.data?.csrfToken,
      });
      await queryClient.invalidateQueries({ queryKey: keys.orgs });
      router.replace(`/app/${joined.org.slug}`);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.body.message : 'Something went wrong. Try again.',
      );
      setJoining(null);
    }
  }

  if (!user) return null;
  if (!user.emailVerified) {
    return (
      <Card title="Waiting for an invite?">
        Verify {user.email} with the link we sent you, and invites from your team will show up here.
        Or open the invite link they sent you.
      </Card>
    );
  }
  if (invites.isPending) {
    return (
      <Card title="Waiting for an invite?">
        <LoadingState label="Looking for invites…" className="p-0 pt-1" />
      </Card>
    );
  }
  const items = invites.data ?? [];
  if (items.length === 0) {
    return (
      <Card title="Waiting for an invite?">
        No invites found for {user.email}. Ask your team to invite that address, or open the invite
        link they sent you.
      </Card>
    );
  }
  return (
    <Card title={items.length === 1 ? 'You’ve been invited' : 'You’ve been invited to these'}>
      <FormError message={error} />
      <ul className="mt-2 divide-y divide-line">
        {items.map((invitation) => (
          <li key={invitation.id} className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-fg">{invitation.orgName}</span>
              <span className="block text-xs text-fg-3">As {roleLabel(invitation.role)}</span>
            </span>
            <Button
              size="sm"
              variant="primary"
              disabled={joining !== null}
              onClick={() => void join(invitation)}
            >
              {joining === invitation.id ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Join
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function CreateCard() {
  const [open, setOpen] = useState(false);
  return (
    <Card title="Create a new studio">
      Start fresh and set up your own. You’ll be able to invite your team once you’re in.
      {open ? (
        <CreateStudioForm />
      ) : (
        <Button
          variant="brand"
          size="lg"
          className="mt-4 w-full"
          onClick={() => setOpen(true)}
          aria-expanded={false}
        >
          <Plus aria-hidden />
          Create studio
        </Button>
      )}
    </Card>
  );
}

function CreateStudioForm() {
  const allowance = useStudioAllowance();
  const me = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const created = await apiFetch<OrgWithRole>('/orgs', {
        method: 'POST',
        body: { name, slug },
        csrfToken: me.data?.csrfToken,
      });
      await queryClient.invalidateQueries({ queryKey: keys.orgs });
      await queryClient.invalidateQueries({ queryKey: ['account', 'studio-allowance'] });
      const path = startPath(me.data?.user.startWith ?? null);
      router.replace(`/app/${created.org.slug}${path || '?welcome=1'}`);
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((detail) => [detail.path, detail.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : caught.body.message);
      } else {
        setError('Something went wrong. Try again.');
      }
      setPending(false);
    }
  }

  if (allowance.data?.canAdd === false)
    return (
      <div className="space-y-3">
        <AllowanceCount data={allowance.data} kind="studios" />
        <UpgradeButton />
      </div>
    );
  return (
    <form onSubmit={(event) => void onSubmit(event)} className="mt-5 space-y-4">
      <FormError message={error} />
      <Field label="Studio name" htmlFor="name" error={fieldErrors.name}>
        <Input
          id="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (!slugTouched) {
              setSlug(slugify(event.target.value));
            }
          }}
          required
          maxLength={80}
          autoFocus
          placeholder="Nightfall Studios"
        />
      </Field>
      <Field
        label="URL"
        htmlFor="slug"
        hint={`Your studio address: /app/${slug || 'your-studio'}`}
        error={fieldErrors.slug}
      >
        <Input
          id="slug"
          value={slug}
          onChange={(event) => {
            setSlugTouched(true);
            setSlug(event.target.value.toLowerCase());
          }}
          required
          minLength={3}
          maxLength={48}
          pattern="[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?"
          className="font-mono text-xs"
          aria-invalid={Boolean(fieldErrors.slug)}
        />
      </Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Create studio
      </Button>
    </form>
  );
}
