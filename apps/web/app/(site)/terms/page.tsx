import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Terms of service',
  description: 'The terms for using shipLua during early access.',
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Legal"
        title="Terms of service"
        lead="DRAFT — for lawyer review. Not final legal terms; counsel must approve before launch. Last updated 28 October 2026."
      />
      <Prose className="mt-10">
        <p className="rounded-md bg-bg-subtle px-3 py-2 text-sm text-fg-2 hairline not-prose">
          DRAFT — for lawyer review. Placeholder text only until counsel signs off. Acceptance is
          still recorded as proof (user, version, timestamp, IP hash).
        </p>
        <h2>Early access</h2>
        <p>
          shipLua is in early access and free to use. Features may change, and some are still being
          built. The service is provided as is, without guarantees that it is free of errors or
          always available.
        </p>

        <h2>Your data and your game</h2>
        <p>
          Your studio owns its data and its game content. shipLua uses them only to run the service
          for you, as described in the <Link href="/privacy">privacy policy</Link>. shipLua never
          asks for your Roblox password or cookie, and its AI agents only read and propose: changes
          need a person in your studio to approve them.
        </p>

        <h2>Acceptable use</h2>
        <ul>
          <li>Only upload code and connect experiences you have the right to use.</li>
          <li>Do not attack, overload or try to get around the security of the service.</li>
          <li>Do not scrape or try to access another studio&rsquo;s workspace.</li>
          <li>Do not use shipLua for anything that breaks Roblox&rsquo;s terms or the law.</li>
        </ul>
        <p>We may suspend accounts that abuse the service.</p>

        <h2>Changes</h2>
        <p>
          If these terms change, the new version is posted on this page with a new date. Paid plans
          will be announced to every workspace before they exist.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about these terms: use the <Link href="/contact">contact page</Link>.
        </p>
      </Prose>
    </div>
  );
}
