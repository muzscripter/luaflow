import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Update planner' };

export default function UpdatePlanner() {
  return (
    <>
      <PageHeader
        eyebrow="Optimize"
        title="Update planner"
        lead="shipLua tells you what to put in your next update and when to ship it, from your own game’s numbers and players. You say yes or no."
      />
      <Prose className="mt-10">
        <h2>What it does, in short</h2>
        <ul>
          <li>
            <strong>Shows how the game is doing.</strong> Players, retention, session length,
            crashes and revenue this week against last week. What got better, what slipped.
          </li>
          <li>
            <strong>Plans the next update.</strong> Fixes for what hurts players, quality of life,
            settings players ask for, new content or features that fit your game, codes, and balance
            changes worth testing first.
          </li>
          <li>
            <strong>Builds hype before it ships.</strong> It can add a short lead-up event: a
            countdown, a teaser, or “join the group for the code”, so players come back on update
            day.
          </li>
          <li>
            <strong>Picks a time to ship.</strong> From when your players are actually on: busiest
            day, busiest hour, their main countries and platforms.
          </li>
        </ul>

        <h2>Example</h2>
        <p>
          Your day 1 retention slipped, players keep asking for a sprint toggle, and most of your
          players are in the United States and play on Saturday evenings. The planner proposes
          “Update 4”: fix the crash in the shop, add a sprint toggle in settings, a new map that
          fits your progression, a <code>MAP4</code> code, and a two-day countdown event. It
          suggests going live Saturday 2 PM New York time, two hours before your busiest hour. You
          untick what you don’t want and accept. shipLua creates the update, the tasks and the
          event.
        </p>

        <h2>Where the timing comes from</h2>
        <ul>
          <li>
            Hours of the day come from the <Link href="/docs/install-sdk">shipLua SDK</Link> (last
            14 days). Roblox analytics are daily, so without the SDK shipLua can pick a day but not
            an hour, and says the hour is a general default.
          </li>
          <li>Countries and platforms also come from the SDK.</li>
          <li>
            Roblox and the SDK do not tell anyone how old players are. shipLua never guesses ages.
          </li>
        </ul>

        <Callout title="The AI proposes, you decide">
          Nothing changes in your game or your task board until someone who manages updates accepts
          the plan. Big balance or progression changes are offered as an{' '}
          <Link href="/docs/ab-testing">A/B test</Link> first, so you can see what keeps players
          longer before everyone gets it.
        </Callout>

        <h2>Plan from inside Studio</h2>
        <p>
          Connect Roblox’s official Studio MCP and the{' '}
          <Link href="/docs/ai-tools">shipLua MCP</Link> to the same coding agent (Claude Code,
          Cursor, Codex or VS Code). Then run the <code>plan_next_update</code> prompt. The agent
          reads the place you have open (what systems it has: codes, shops, quests, settings), reads
          your numbers from shipLua, and sends the plan to shipLua for you to accept. It only reads
          the place unless you ask it to change something. Two more prompts:{' '}
          <code>improve_game</code> (the few changes most likely to keep players longer) and{' '}
          <code>fix_from_feedback</code> (finds the scripts behind what players complain about).
        </p>
        <p>
          No agent? The shipLua Studio plugin’s “Check this place” tells shipLua what the place
          contains, and the planner uses that instead.
        </p>

        <h2>Steps</h2>
        <ol>
          <li>
            Open your game, then <strong>Update planner</strong>.
          </li>
          <li>
            Press <strong>Plan the next update</strong>. The AI reads your numbers and proposes a
            plan.
          </li>
          <li>Review it on the same page or in Approvals. Untick steps you don’t want, accept.</li>
          <li>
            Want it every week? Make a scheduled agent on <strong>Agents and approvals</strong> that
            can read “Update timing” and propose plans.
          </li>
        </ol>
      </Prose>
    </>
  );
}
