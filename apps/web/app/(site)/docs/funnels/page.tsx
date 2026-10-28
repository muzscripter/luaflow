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
        lead="A funnel counts players who reach each event in turn, and how long that takes, from ShipLua SDK events."
      />
      <Prose className="mt-10">
        <p>
          Open a game and choose <strong>Funnels</strong> under Analytics. Search also finds it:
          press <strong>Ctrl+K</strong> (or ⌘K) and type funnel.
        </p>

        <h2>Steps</h2>
        <p>
          A funnel has two to ten steps. Each step is an SDK event: a category and a name such as{' '}
          <code>Tutorial:Start</code>, or a prefix such as <code>Shop:*</code>. Conversion is the
          share of players who sent step 1 and later reached that step. Drop-off is the share of the
          previous step who did not continue. The median is the typical time from the previous step,
          for funnels that require an order.
        </p>
        <ul>
          <li>
            <strong>In order.</strong> Each step counts only at or after the previous one, and
            inside the window that starts at step 1.
          </li>
          <li>
            <strong>Any order.</strong> After step 1, the other steps can arrive in any order before
            the window ends.
          </li>
          <li>
            The window is 1 hour to 30 days. A step that lands exactly on the end of the window
            still counts.
          </li>
          <li>
            A player can start the funnel more than once. The attempt that reaches the furthest step
            is the one that counts, and the earliest of those on a tie.
          </li>
        </ul>
        <p>
          Funnels use <strong>live</strong> events. Studio test events do not fill a funnel. If the
          SDK has never sent an event, the page points you at installing the SDK and connecting the
          game instead of saying that nobody reached step 1.
        </p>

        <h2>Saved funnels</h2>
        <p>
          <strong>Save funnel</strong> stores the steps, the window and whether order matters. It
          does not store the date range. People you share it with can reopen it from{' '}
          <strong>Saved funnel</strong> on the same game. “Everyone in the studio” is visible to the
          studio; “Only me” stays with you.
        </p>
        <p>
          See <Link href="/docs/saved-funnels">Saved funnels</Link> for sharing and reopening a
          definition.
        </p>
        <p>
          The menu shows which funnel is open. After a reload, a funnel you opened stays selected
          (the address has <code>?saved=</code>). Until you pick one, the steps are the tutorial
          template, and the page says so. Saving confirms with a toast and selects the funnel you
          just stored.
        </p>

        <h2>Funnel assistant</h2>
        <p>
          Describe the funnel in a sentence. ShipLua drafts the definition and Luau that calls{' '}
          <code>ShipLua:TrackFunnelStep</code>, which sends category <code>funnel</code> and the
          name <code>FunnelName:StepName</code>. Use the steps in the builder, copy the Luau, or
          copy the task prompt into Claude Code, Codex, Cursor, or a CLI.
        </p>
        <p>
          The same draft is the MCP tool <code>draft_funnel</code> and the prompt{' '}
          <code>instrument_funnel</code>. The draft does not call a model and does not read or edit
          the place. Your coding agent places the calls. See{' '}
          <Link href="/docs/ai-tools">AI, MCP and editors</Link> to connect one, and{' '}
          <Link href="/docs/track-events">Track events</Link> for the other SDK calls.
        </p>

        <Callout title="How the count is defined">
          The exact rules, the player cap, and how a saved funnel is stored are in the engineering
          note <code>docs/analytics/FUNNELS.md</code> in the repository.
        </Callout>
      </Prose>
    </>
  );
}
