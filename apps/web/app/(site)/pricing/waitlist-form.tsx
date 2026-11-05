'use client';

import type { BillingCatalogDto, WaitlistPlan } from '@luaflow/contracts';
import { Check, Loader2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Toaster, useToast } from '@/components/ui/toaster';
import { formText } from '@/lib/form';
import { errorMessage } from '@/lib/api-errors';

const PLANS: { id: WaitlistPlan; label: string }[] = [
  { id: 'CREATOR', label: 'Pro' },
  { id: 'STUDIO', label: 'Pro Plus' },
  { id: 'STUDIO_PRO', label: 'Enterprise' },
];

function planFromHash(hash: string): WaitlistPlan | null {
  const id = hash.replace(/^#waitlist-?/, '');
  return PLANS.some((plan) => plan.id === id) ? (id as WaitlistPlan) : null;
}

/** Email capture for paid plans. Nothing here starts a charge. */
export function WaitlistForm({ catalog }: { catalog: BillingCatalogDto | null }) {
  return (
    <Toaster placement="site">
      <WaitlistFormBody catalog={catalog} />
    </Toaster>
  );
}

function WaitlistFormBody({ catalog }: { catalog: BillingCatalogDto | null }) {
  const toast = useToast();
  const plans = PLANS.map((plan) => {
    const current = catalog?.plans.find((item) => item.id === plan.id);
    return current ? { id: plan.id, label: `${current.name} · $${current.priceUsdMonthly}` } : plan;
  });
  const [plan, setPlan] = useState<WaitlistPlan>('CREATOR');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    const apply = () => {
      const next = planFromHash(window.location.hash);
      if (next) setPlan(next);
    };
    // A plan button always preselects its plan, even when the hash is already the same.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest('a[href^="#waitlist-"]');
      const next = link ? planFromHash(link.getAttribute('href') ?? '') : null;
      if (next) setPlan(next);
    };
    apply();
    window.addEventListener('hashchange', apply);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('hashchange', apply);
      document.removeEventListener('click', onClick);
    };
  }, []);

  /** Inline message for screen readers and the form, plus a toast. */
  function fail(message: string) {
    setError(message);
    toast.error('Couldn’t join the waitlist', message);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setPending(true);
    // The schemas and API client load on submit, so the pricing page does not ship them up front.
    let modules;
    try {
      modules = await Promise.all([import('@luaflow/contracts'), import('@/lib/api')]);
    } catch {
      setPending(false);
      fail('The form could not load. Check your connection and try again.');
      return;
    }
    const [{ WaitlistRequestSchema }, { ApiError, apiFetch }] = modules;
    const parsed = WaitlistRequestSchema.safeParse({
      email: formText(form, 'email'),
      plan,
      website: formText(form, 'website'),
    });
    if (!parsed.success) {
      setPending(false);
      fail(parsed.error.issues[0]?.message ?? 'Enter a valid email.');
      return;
    }
    try {
      await apiFetch('/public/waitlist', { method: 'POST', body: parsed.data });
      setSentTo(parsed.data.email);
      toast.success('You’re on the list', `We’ll email ${parsed.data.email} when this plan opens.`);
    } catch (caught) {
      fail(
        caught instanceof ApiError && caught.status === 429
          ? 'Too many signups from this network. Try again in an hour.'
          : errorMessage(caught),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      id="waitlist"
      aria-labelledby="waitlist-title"
      className="relative mx-auto mt-16 max-w-xl scroll-mt-24"
    >
      <span id="waitlist-CREATOR" className="absolute -top-24" />
      <span id="waitlist-STUDIO" className="absolute -top-24" />
      <span id="waitlist-STUDIO_PRO" className="absolute -top-24" />
      <h2
        id="waitlist-title"
        className="text-center font-display text-2xl font-semibold tracking-tight"
      >
        Join the waitlist
      </h2>
      <p className="mx-auto mt-3 max-w-md text-center text-sm leading-6 text-fg-2">
        Paid plans are not open yet. Leave your email and the plan you want. We’ll write when you
        can start, and nothing is charged before then. We use your email only for this, as the{' '}
        <Link href="/privacy" className="underline underline-offset-4 hover:text-fg">
          privacy policy
        </Link>{' '}
        says.
      </p>
      {sentTo ? (
        <div role="status" className="mt-8 rounded-2xl bg-surface p-6 text-center hairline">
          <span className="mx-auto flex size-8 items-center justify-center rounded-full bg-fg text-bg">
            <Check className="size-4" aria-hidden />
          </span>
          <p className="mt-4 text-sm font-medium text-fg">You’re on the list.</p>
          <p className="mt-1.5 text-sm text-fg-2">
            We’ll email <span className="text-fg">{sentTo}</span> when this plan opens.
          </p>
        </div>
      ) : (
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
          <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <legend className="sr-only">Plan</legend>
            {plans.map((item) => (
              <label
                key={item.id}
                className={`flex cursor-pointer items-center justify-center rounded-lg px-3 py-2.5 text-center text-sm ring-1 ring-inset ${
                  plan === item.id
                    ? 'bg-white/[0.08] text-fg ring-white/30'
                    : 'text-fg-2 ring-white/10 hover:text-fg'
                }`}
              >
                <input
                  type="radio"
                  name="plan"
                  value={item.id}
                  checked={plan === item.id}
                  onChange={() => setPlan(item.id)}
                  className="sr-only"
                />
                {item.label}
              </label>
            ))}
          </fieldset>
          <label className="block text-sm font-medium text-fg" htmlFor="waitlist-email">
            Email
          </label>
          <input
            id="waitlist-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            placeholder="you@studio.com"
            className="h-11 w-full rounded-lg bg-bg-subtle px-3 text-base text-fg hairline placeholder:text-fg-2 focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--color-accent)] sm:text-sm"
          />
          <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label htmlFor="waitlist-website">Website</label>
            <input id="waitlist-website" name="website" tabIndex={-1} autoComplete="off" />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {pending ? 'Joining…' : 'Join the waitlist'}
          </Button>
        </form>
      )}
    </section>
  );
}
