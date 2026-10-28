import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Data Use Policy',
  description:
    'DRAFT for lawyer review: how shipLua uses account and studio data, including AI improvement.',
};

export default function DataUsePage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Legal"
        title="Data Use Policy"
        lead="DRAFT — for lawyer review. Not final legal terms; counsel must approve before launch. Last updated 28 October 2026."
      />
      <Prose className="mt-10">
        <p className="rounded-md bg-bg-subtle px-3 py-2 text-sm text-fg-2 hairline not-prose">
          DRAFT — for lawyer review. Placeholder text only until counsel signs off.
        </p>

        <h2>What we store</h2>
        <p>
          Account identity, studio work (experiences, tasks, Brain investigations, approvals),
          encrypted Roblox connection tokens you grant, and security logs. See also the{' '}
          <Link href="/privacy">privacy policy</Link> and{' '}
          <Link href="/docs/data-handling">data handling</Link> docs.
        </p>

        <h2>Service operation</h2>
        <p>
          We use your data to operate shipLua for your studio: sign-in, Brain answers, Guardian,
          analytics summaries, billing, and security.
        </p>

        <h2>AI features in product</h2>
        <p>
          Optional AI features send only the studio data needed for the request to our model
          provider. Scripts for AI review are sealed and erased when the review ends (or after 24
          hours). Prompts never receive Roblox passwords or cookies.
        </p>

        <h2>AI-improvement opt-in (separate, default off)</h2>
        <p>
          Separately from accepting these terms, you may opt in (Settings → AI) to let shipLua
          capture Brain investigations (question, tools used, answer, thumbs feedback, approval
          decision, later outcome) to improve prompts, few-shot examples, and retrieval. Default is
          off. You can turn it off anytime. Opting out stops new capture; already-trained models
          cannot be surgically unwound. No Roblox player personal data is included; captures are
          anonymized before any training export.
        </p>

        <h2>No sale of data</h2>
        <p>We do not sell your data or use it for advertising.</p>

        <h2>Retention and deletion</h2>
        <p>
          You may delete your account. Policy acceptance proofs may be retained as required for
          compliance after counsel review. Learning captures still under our control are removed or
          tombstoned on opt-out or erasure where feasible.
        </p>

        <h2>Contact</h2>
        <p>
          Questions: use the <Link href="/contact">contact page</Link>.
        </p>
      </Prose>
    </div>
  );
}
