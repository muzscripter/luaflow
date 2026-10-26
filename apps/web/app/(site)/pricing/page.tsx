import { ArrowRight, Check } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/site/prose';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'LuaFlow is free during early access.',
};

const INCLUDED = [
  'Guardian audits of .rbxlx, .rbxmx and Rojo exports, up to 50 MB each',
  'Finding history, regression detection and triage',
  'Multiple experiences per workspace',
  'Team members with role-based access',
  'Append-only activity log',
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Pricing"
        title="Free while we build it with you."
        lead="LuaFlow is in early access. Everything that works today is free. We will publish paid plans, with notice, before any charge applies."
      />

      <div className="mt-14 grid gap-px overflow-hidden rounded-xl bg-line hairline md:grid-cols-[1.3fr_1fr]">
        <div className="bg-bg p-6 md:p-8">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl font-semibold tracking-tight">Early access</h2>
            <span className="font-mono text-2xs text-signal">AVAILABLE NOW</span>
          </div>
          <p className="mt-4 flex items-baseline gap-2">
            <span className="font-display text-5xl font-semibold tracking-tight">$0</span>
            <span className="text-sm text-fg-3">no card required</span>
          </p>
          <ul className="mt-8 space-y-3">
            {INCLUDED.map((item) => (
              <li key={item} className="flex gap-3 text-sm leading-6 text-fg-2">
                <Check className="mt-1 size-4 shrink-0 text-signal" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <Button asChild variant="primary" size="lg" className="mt-8">
            <Link href="/signup">
              Create a workspace <ArrowRight />
            </Link>
          </Button>
        </div>
        <div className="flex flex-col bg-bg-subtle p-6 md:p-8">
          <h2 className="font-display text-xl font-semibold tracking-tight">Studio plans</h2>
          <p className="mt-1 font-mono text-2xs text-fg-3">NOT YET AVAILABLE</p>
          <p className="mt-6 text-sm leading-6 text-fg-2">
            Paid plans will cover capabilities that cost us to run: live Roblox connections,
            scheduled audits, analytics and AI-assisted operations. Prices are not set yet.
          </p>
          <p className="mt-4 text-sm leading-6 text-fg-2">
            Early-access workspaces will hear about paid plans before they launch. Nothing is
            charged automatically: there is no card on file.
          </p>
        </div>
      </div>
    </div>
  );
}
