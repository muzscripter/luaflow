import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';
import { UseCaseGrid } from '@/components/site/use-cases';

export const metadata: Metadata = { title: 'What ShipLua does' };

export default function WhatShipLuaDoes() {
  return (
    <>
      <PageHeader
        eyebrow="Start here"
        title="What ShipLua does"
        lead="ShipLua reads your Roblox game's numbers, tells you what to fix, and helps you test and ship the fix."
      />
      <Prose className="mt-10">
        <h2>In one minute</h2>
        <ul>
          <li>
            <strong>See.</strong> How many people play, how many come back, where they quit, and how
            much Robux you earn. From Roblox and from the ShipLua SDK in your game.
          </li>
          <li>
            <strong>Test.</strong> Give different players a different version of something and keep
            the one that works best.
          </li>
          <li>
            <strong>Ask.</strong> The AI reads your numbers and tells you what to change next. It
            plans the work but never ships anything without a person saying yes.
          </li>
          <li>
            <strong>Ship.</strong> Plan updates and events, track the tasks, and see if each update
            helped.
          </li>
        </ul>
      </Prose>

      <div className="mt-10 max-w-4xl">
        <UseCaseGrid />
      </div>

      <Prose className="mt-4">
        <h2>Example: test how fast players level up</h2>
        <p>
          You think leveling is too slow and players quit early. Instead of guessing, you test it.
        </p>
        <ol>
          <li>
            Make a test called <code>Progression</code> with two groups: <strong>Normal</strong> and{' '}
            <strong>Fast</strong> (say 1.5× XP). Half your new players go in each group. Each player
            stays in the same group every time they play.
          </li>
          <li>
            Your server script asks ShipLua which group a player is in and gives them that XP rate.
            Two players in the same server can level at different speeds.
          </li>
          <li>
            After a few days ShipLua shows which group came back more on day 1 and day 7, and
            whether it hurt Robux. If the result is not clear yet, it tells you how many more
            players it needs.
          </li>
          <li>
            Roll the winner out to everyone with a{' '}
            <Link href="/docs/remote-configs">remote config</Link>, without publishing a new place.
          </li>
        </ol>
        <p>
          The AI can draft this test for you from your numbers, or you set it up by hand. A person
          always starts it. See <Link href="/docs/ab-testing">A/B testing</Link> for the code.
        </p>

        <h2>Example: &ldquo;Why are my numbers going down?&rdquo;</h2>
        <p>
          Ask the assistant in plain words. It looks at your players, retention, crash rate and
          recent updates, and answers with a chart and what to try first. For example: day 1
          retention fell after Update 41, most new players now quit at tutorial step 3, and the
          crash rate went up. Fix the crash, then test a shorter tutorial.
        </p>

        <h2>LiveOps without hiring a team</h2>
        <p>
          Small studios rarely have someone whose job is to watch the numbers and plan the next
          event. ShipLua does that part: it watches for drops, flags problems after an update, and
          drafts the plan. You decide what ships.
        </p>

        <h2>AI update planner</h2>
        <Callout title="Coming soon">
          This part is being built now. The details below may change before it ships.
        </Callout>
        <p>Tell ShipLua when you want to update, and it plans the update with you:</p>
        <ul>
          <li>
            What to add, from your numbers and player feedback: new content, new features, or
            quality-of-life fixes like settings.
          </li>
          <li>
            What to run around it, like an event before the update so players sign up and come back
            for it.
          </li>
          <li>When to ship, based on when your players are online.</li>
          <li>The task list for your team, drafted for you to accept.</li>
        </ul>

        <h2>What ShipLua never does</h2>
        <ul>
          <li>Change your live game without a person saying yes.</li>
          <li>Ask for your Roblox password or cookie.</li>
          <li>Show other studios your numbers.</li>
        </ul>
        <p>
          Ready? <Link href="/docs">Set up ShipLua in about ten minutes</Link>.
        </p>
      </Prose>
    </>
  );
}
