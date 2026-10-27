import type { Metadata } from 'next';
import Link from 'next/link';
import { CodeBlock } from '@/components/site/code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'A/B testing' };

const TUTORIAL = `local function startTutorial(player)
	-- "Control" is also what players get if the test is off or ShipLua is unreachable.
	local variant = ShipLua:GetVariant(player, "Tutorial", "Control")
	if variant == "Short" then
		ShortTutorial.Run(player) -- a different ScreenGui, steps or script
	else
		ClassicTutorial.Run(player)
	end
end`;

export default function AbTesting() {
  return (
    <>
      <PageHeader
        eyebrow="Optimize"
        title="A/B testing"
        lead="Show different players a different tutorial, shop or reward, and see which one keeps more of them."
      />
      <Prose className="mt-10">
        <h2>How it works</h2>
        <ul>
          <li>
            You create a test in ShipLua with a key (for example <code>Tutorial</code>), 2 to 5
            variants and a split such as 50/50 or 90/10.
          </li>
          <li>
            Each player is assigned once and keeps the same variant in every server and session. Two
            players in the same server can see different versions.
          </li>
          <li>
            Your server script asks for the variant and decides what to show. Anything server code
            controls can be tested: which UI to clone into <code>PlayerGui</code>, tutorial steps,
            prices shown, reward sizes.
          </li>
          <li>
            If the test is off, the player is not enrolled, or ShipLua cannot be reached, the player
            gets the default you pass. The game never waits for ShipLua.
          </li>
        </ul>
        <CodeBlock label="Server Script" code={TUTORIAL} />

        <h2>Reading results</h2>
        <p>
          Pick a primary metric (day 1 or day 7 retention, sessions, playtime, payer conversion,
          Robux per player or error rate) and guardrails that must not get worse. Results show each
          variant with a 95% range, the lift against control, and a check that the split really came
          out as planned. ShipLua only calls a variant better or worse when the test says so;
          otherwise it tells you how many more players it needs.
        </p>

        <Callout title="People launch, AI drafts">
          The assistant can propose a test from your numbers, but only a member with release rights
          can start or stop one. Every launch is recorded in the activity log.
        </Callout>

        <h2>Steps</h2>
        <ol>
          <li>
            Open the experience, then <strong>Experiments &gt; Create experiment</strong>.
          </li>
          <li>Choose the audience (everyone or a segment), variants, split and metrics.</li>
          <li>Add the code above and publish the place.</li>
          <li>
            Start the test. Exposures count from the first time <code>GetVariant</code> runs for a
            player.
          </li>
        </ol>
        <p>
          To change a value for everyone, use a{' '}
          <Link href="/docs/remote-configs">remote config</Link> instead.
        </p>
      </Prose>
    </>
  );
}
