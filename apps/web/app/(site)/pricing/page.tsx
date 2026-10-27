import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PricingTier } from '@/components/glossy/pricing-tier';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'ShipLua is free during early access.',
};

function Feature({ title, detail }: { title: string; detail?: string }): ReactNode {
  return (
    <>
      <span className="block font-medium text-fg">{title}</span>
      {detail ? (
        <span className="mt-0.5 block text-[13px] leading-5 text-fg-3">{detail}</span>
      ) : null}
    </>
  );
}

const EARLY_ACCESS: ReactNode[] = [
  <Feature
    key="audits"
    title="Script audits"
    detail="Place files, Rojo folders and the Studio plugin, up to 50 MB each"
  />,
  <Feature
    key="history"
    title="Audit history"
    detail="Every audit compared with the last; regressions reopen"
  />,
  <Feature
    key="health"
    title="Game health"
    detail="Crash, memory and frame-rate checks from Roblox analytics"
  />,
  <Feature key="review" title="AI review" detail="60 reviews a month per workspace" />,
  <Feature
    key="agents"
    title="Coding agent access"
    detail="Claude Code, Codex and Cursor through the ShipLua MCP server"
  />,
  <Feature
    key="team"
    title="Unlimited team members"
    detail="Roles and an append-only activity log"
  />,
];

const STUDIO: ReactNode[] = [
  <Feature key="scheduled" title="Scheduled audits" />,
  <Feature key="alerts" title="Alerts on regressions" />,
  <Feature key="review" title="Higher AI review limits" />,
  <Feature key="history" title="Longer analytics history" />,
];

const LARGER: ReactNode[] = [
  <Feature key="studios" title="Several studios in one account" />,
  <Feature key="security" title="Security review and data terms" />,
  <Feature key="support" title="Priority support" />,
];

export default function PricingPage() {
  return (
    <div className="relative isolate overflow-hidden">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-28">
        <div className="mx-auto max-w-3xl text-center motion-safe:animate-fade-up">
          <h1 className="t-hero">Free while we build it with you.</h1>
          <p className="t-lead mx-auto mt-5 max-w-[52ch]">
            Everything that works today costs nothing. Paid plans will be announced to every
            workspace before they exist, and there is no card on file to charge.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
          <PricingTier
            featured
            className="site-reveal site-spotlight"
            name="Early access"
            status="Available now"
            price="$0"
            period="/ workspace"
            pitch="Everything ShipLua does today, for your whole team."
            cta={{ label: 'Create a workspace', href: '/signup' }}
            note="No card needed."
            features={EARLY_ACCESS}
          />
          <PricingTier
            className="site-reveal site-spotlight"
            name="Studio"
            status="Planned"
            price={null}
            pitch="For teams shipping updates every week."
            cta={{ label: 'Tell us what you need', href: '/contact' }}
            features={STUDIO}
          />
          <PricingTier
            className="site-reveal site-spotlight"
            name="Larger studios"
            status="Planned"
            price={null}
            pitch="For publishers running several games."
            cta={{ label: 'Talk to us', href: '/contact' }}
            features={LARGER}
          />
        </div>
        <p className="mt-8 text-center text-xs text-fg-3">
          Planned plans are not available to buy. Nothing is charged automatically.
        </p>
      </div>
    </div>
  );
}
