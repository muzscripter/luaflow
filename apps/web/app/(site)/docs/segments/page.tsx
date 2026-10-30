import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Segments' };

export default function SegmentsDocs() {
  return (
    <>
      <PageHeader
        eyebrow="Optimize"
        title="Segments"
        lead="A saved rule for a group of players, reused by experiments, remote configs and analytics."
      />
      <Prose className="mt-10">
        <p>
          A segment combines a player’s shipLua totals (sessions, playtime, purchases, Robux spent,
          first and last seen, country, platform, build, level) with events they did or did not send
          in the last 1 to 90 days. Conditions sit in “all of” or “any of” groups, nested up to
          three levels.
        </p>
        <p>
          Membership is worked out on shipLua’s servers when a segment is used. Your game never sees
          segment rules or other players’ data. Only live events count; Studio test events do not.
        </p>
        <h2>Members</h2>
        <p>
          A segment’s page shows how many players are in it now and its rule in plain words. The
          count is kept for 15 minutes, then counted again, and shipLua recounts active segments in
          the background, so lists show a recent number without waiting. Editing the conditions
          clears the count. <strong>Snapshots</strong> keep the size at one moment for later
          comparison.
        </p>
        <h2>From a funnel drop-off</h2>
        <p>
          On a funnel’s <strong>Drop-off</strong> view,{' '}
          <strong>Make a segment from this drop-off</strong> drafts a segment of players who did one
          step but not the next, over the same number of days as the funnel range. Segments do not
          know a funnel’s order or window, so the count can differ slightly from the funnel. See{' '}
          <Link href="/docs/funnels">Funnels</Link>.
        </p>
        <h2>Using a segment</h2>
        <p>
          Pick a segment as the audience of an <Link href="/docs/ab-testing">A/B test</Link> or a{' '}
          <Link href="/docs/remote-configs">remote config</Link> rule, or filter analytics to it.
          Archived segments leave the pickers but keep working where they are already used.
        </p>
      </Prose>
    </>
  );
}
