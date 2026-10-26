'use client';

import type { OrgWithRole } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Wordmark } from '@/components/brand';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { keys, useMe, useOrgs } from '@/lib/queries';
import { slugify } from '@/lib/slug';

export default function NewWorkspacePage() {
  const me = useMe();
  const orgs = useOrgs();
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
      router.replace(`/app/${created.org.slug}?welcome=1`);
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

  const hasOrgs = (orgs.data?.length ?? 0) > 0;

  return (
    <div className="relative flex min-h-dvh flex-col">
      <div aria-hidden className="bg-grid absolute inset-0 opacity-60" />
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Wordmark />
        {hasOrgs ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/app">Cancel</Link>
          </Button>
        ) : null}
      </header>
      <main id="main" className="relative flex flex-1 justify-center px-4 pt-8 pb-16 sm:pt-16">
        <div className="w-full max-w-sm animate-fade-up">
          <p className="font-mono text-2xs tracking-[0.14em] text-signal uppercase">
            {hasOrgs ? 'New workspace' : 'Step 1 of 2'}
          </p>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight">
            Name your workspace
          </h1>
          <p className="mt-2 text-sm text-fg-2">
            Usually your studio or group name. You can invite your team after this.
          </p>
          <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
            <FormError message={error} />
            <Field label="Workspace name" htmlFor="name" error={fieldErrors.name}>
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
              hint={`Your workspace address: /app/${slug || 'your-studio'}`}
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
              Create workspace
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
