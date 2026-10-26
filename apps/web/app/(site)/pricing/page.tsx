import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'ShipLua is free during early access.',
};

const INCLUDED = [
  ['Script audits', 'Place files, Rojo folders and the Studio plugin, up to 50 MB each'],
  ['History', 'Every audit compared with the last; regressions reopen'],
  ['Game health', 'Crash, memory and frame-rate checks from Roblox analytics'],
  ['AI review', '60 reviews a month per workspace'],
  ['Assistant and feedback', 'Plans and player notes from your own data'],
  ['Team', 'Unlimited members with roles and an activity log'],
];

const LATER = [
  'Scheduled audits and alerts',
  'Higher AI review limits',
  'Longer analytics history',
  'Priority support',
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <div className="max-w-2xl">
        <p className="t-eyebrow">Pricing</p>
        <h1 className="t-h2 mt-2 md:text-[2.75rem]">Free during early access.</h1>
        <p className="t-lead mt-4">
          Everything that works today costs nothing. Paid plans will be announced to every workspace
          before they exist, and there is no card on file to charge.
        </p>
      </div>

      <div className="mt-12 grid gap-px overflow-hidden rounded-xl bg-line hairline lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
        <div className="bg-surface p-6 md:p-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-sm text-fg-2">Early access</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-semibold tracking-[-0.03em]">$0</span>
                <span className="text-sm text-fg-3">per workspace</span>
              </p>
            </div>
            <Button asChild variant="primary" size="lg">
              <Link href="/signup">
                Create a workspace <ArrowRight />
              </Link>
            </Button>
          </div>
          <dl className="mt-8 grid gap-x-8 border-t border-line sm:grid-cols-2">
            {INCLUDED.map(([title, body]) => (
              <div key={title} className="border-b border-line py-3.5">
                <dt className="text-sm text-fg">{title}</dt>
                <dd className="mt-0.5 text-[13px] leading-5 text-fg-3">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="bg-bg-subtle p-6 md:p-8">
          <p className="text-sm text-fg-2">Later, for larger studios</p>
          <p className="mt-1 text-[13px] leading-6 text-fg-3">
            Not available yet and not priced. Planned around what costs us to run:
          </p>
          <ul className="mt-5 space-y-2.5 text-[13px] text-fg-2">
            {LATER.map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <span aria-hidden className="h-px w-3 bg-fg-4" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
