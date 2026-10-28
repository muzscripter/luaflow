import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Funnels' };

export default function FunnelsDocs() {
  return (
    <>
      <PageHeader
        eyebrow="Analytics SDK"
        title="Funnels"
        lead="See how many players reach each step you track, and where they drop out."
      />
      <Prose className="mt-10">
        <p>
          A funnel counts players who send each event in turn, inside a time window, from shipLua
          SDK events. Conversion is the share of players from step 1 who reach each later step. Open
          a game, then <strong>Funnels</strong>.
        </p>

        <h2>Set the steps</h2>
        <ul>
          <li>
            Two to ten steps. Each step is an event category and a name, plus an optional label.
          </li>
          <li>
            Names match what you send from the game, such as <code>Shop:Open</code>, or a prefix
            such as <code>Shop:*</code>. See <Link href="/docs/track-events">Track events</Link>.
          </li>
          <li>
            The window is 1 hour, 6 hours, 1 day, 3 days, 7 days or 30 days. A player has to finish
            every step within that window of the first one.
          </li>
          <li>
            <strong>Steps in this order</strong> is on by default. Turn it off to count the steps in
            any order, still inside the window.
          </li>
        </ul>

        <h2>What the result shows</h2>
        <p>
          Pick a date range and run the funnel. The first step has to fall in those dates. Later
          steps can fall after the range, as long as they are inside the window. Each step shows how
          many players reached it, the share of step 1, how many of the previous step did not
          continue, and the median time since the step before.
        </p>
        <p>
          Split by platform, country or build to compare who converts. shipLua shows the largest
          groups and folds the rest into Other.
        </p>
        <Callout title="Live events, not Studio test events">
          Funnels count events from the live game. Test events you send from Studio show on
          Realtime, and they do not fill a funnel. If more than 200,000 players started, shipLua
          counts the first 200,000 and the result says so.
        </Callout>
        <p>
          Save the steps to run them again: <Link href="/docs/saved-funnels">Saved funnels</Link>.
        </p>
      </Prose>
    </>
  );
}
