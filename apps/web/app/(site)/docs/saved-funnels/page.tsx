import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Saved funnels' };

export default function SavedFunnelsDocs() {
  return (
    <>
      <PageHeader
        eyebrow="Analytics SDK"
        title="Saved funnels"
        lead="Keep a funnel’s steps so you can open the same one again without rebuilding it."
      />
      <Prose className="mt-10">
        <p>
          On <Link href="/docs/funnels">Funnels</Link>, <strong>Save funnel</strong> stores the
          steps, the time window and whether the steps must happen in order. It does not store the
          date range or the split. You pick those again when you run it.
        </p>
        <p>
          Give it a name, then choose who can see it. <strong>Everyone in the studio</strong> is
          visible to members who can read that game’s analytics. <strong>Only me</strong> stays with
          you. Someone else’s private funnel does not appear in your list.
        </p>
        <p>
          Saved funnels are listed on <strong>Funnels</strong> with their state. Open one to see its
          conversion, drop-off and cohorts for the dates you pick. <strong>Edit steps</strong> loads
          it into the builder; saving again stores a new copy. The button is there when your role
          can save analytics.
        </p>
      </Prose>
    </>
  );
}
