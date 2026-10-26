import {
  Activity,
  ArrowRight,
  Bell,
  Bot,
  Building2,
  FileCode2,
  History,
  LifeBuoy,
  MessageSquare,
  ShieldCheck,
  Timer,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BRAND_BUTTON } from '@/components/site/cta';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'ShipLua is free during early access.',
};

type Feature = [LucideIcon, string, string?];

const EARLY_ACCESS: Feature[] = [
  [FileCode2, 'Script audits', 'Place files, Rojo folders and the Studio plugin, up to 50 MB each'],
  [History, 'Audit history', 'Every audit compared with the last; regressions reopen'],
  [Activity, 'Game health', 'Crash, memory and frame-rate checks from Roblox analytics'],
  [Bot, 'AI review', '60 reviews a month per workspace'],
  [MessageSquare, 'Assistant and feedback', 'Plans and player notes from your own data'],
  [Users, 'Unlimited team members', 'Roles and an append-only activity log'],
];

const STUDIO: Feature[] = [
  [Timer, 'Scheduled audits'],
  [Bell, 'Alerts on regressions'],
  [Bot, 'Higher AI review limits'],
  [Activity, 'Longer analytics history'],
];

const LARGER: Feature[] = [
  [Building2, 'Several studios in one account'],
  [ShieldCheck, 'Security review and data terms'],
  [LifeBuoy, 'Priority support'],
];

function Plan({
  name,
  tagline,
  price,
  priceNote,
  badge,
  action,
  features,
  highlight = false,
}: {
  name: string;
  tagline: string;
  price: string;
  priceNote: string;
  badge?: string;
  action: ReactNode;
  features: Feature[];
  highlight?: boolean;
}) {
  return (
    <section
      aria-label={name}
      className={cn(
        'site-reveal flex flex-col rounded-3xl p-7 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]',
        highlight
          ? 'bg-[linear-gradient(to_bottom,rgb(47_91_255/0.12),rgb(255_255_255/0.02)_45%)] shadow-[inset_0_0_0_1px_rgb(47_91_255/0.35)]'
          : 'bg-white/[0.02]',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-[-0.03em]">{name}</h2>
        {badge ? (
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-xs font-medium',
              highlight ? 'bg-brand text-white' : 'bg-white/[0.06] text-fg-3',
            )}
          >
            {badge}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-fg-3">{tagline}</p>
      <p className="mt-7 flex items-end gap-3">
        <span className="text-[2.75rem] leading-none font-semibold tracking-[-0.04em]">
          {price}
        </span>
        <span className="pb-1 text-sm leading-4 text-fg-3">{priceNote}</span>
      </p>
      <div className="mt-7">{action}</div>
      <ul className="mt-8 space-y-4">
        {features.map(([Icon, title, detail]) => (
          <li key={title} className="flex gap-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-fg-3" aria-hidden />
            <span>
              <span className="block text-sm font-medium text-fg">{title}</span>
              {detail ? (
                <span className="mt-0.5 block text-[13px] leading-5 text-fg-3">{detail}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function PricingPage() {
  return (
    <div className="relative isolate overflow-hidden">
      <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
        <div className="site-smoke top-[-200px] left-1/2 h-[520px] w-[900px] -translate-x-1/2 opacity-80" />
      </div>
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-28">
        <div className="mx-auto max-w-3xl text-center motion-safe:animate-fade-up">
          <h1 className="t-hero">Free while we build it with you.</h1>
          <p className="t-lead mx-auto mt-5 max-w-[52ch]">
            Everything that works today costs nothing. Paid plans will be announced to every
            workspace before they exist, and there is no card on file to charge.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Plan
            highlight
            name="Early access"
            tagline="Everything ShipLua does today."
            price="$0"
            priceNote="per workspace"
            badge="Available now"
            features={EARLY_ACCESS}
            action={
              <Button asChild size="lg" className={cn(BRAND_BUTTON, 'w-full')}>
                <Link href="/signup">
                  Create a workspace <ArrowRight />
                </Link>
              </Button>
            }
          />
          <Plan
            name="Studio"
            tagline="For teams shipping updates every week."
            price="Later"
            priceNote="not priced yet"
            badge="Planned"
            features={STUDIO}
            action={
              <Button asChild variant="secondary" size="lg" className="w-full rounded-lg">
                <Link href="/contact">Tell us what you need</Link>
              </Button>
            }
          />
          <Plan
            name="Larger studios"
            tagline="For publishers running several games."
            price="Later"
            priceNote="not priced yet"
            badge="Planned"
            features={LARGER}
            action={
              <Button asChild variant="secondary" size="lg" className="w-full rounded-lg">
                <Link href="/contact">Talk to us</Link>
              </Button>
            }
          />
        </div>
        <p className="mt-8 text-center text-xs text-fg-3">
          Planned plans are not available to buy. Nothing is charged automatically.
        </p>
      </div>
    </div>
  );
}
