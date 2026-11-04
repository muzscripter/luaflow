import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Your first code review' };

export default function FirstAudit() {
  return (
    <>
      <PageHeader
        eyebrow="Code reviews"
        title="Your first code review"
        lead="shipLua reviews your place from inside Roblox Studio with the shipLua plugin. There is nothing to export or upload."
      />
      <Prose className="mt-10">
        <ol>
          <li>
            <Link href="/signup">Create a workspace</Link>. A workspace holds your experiences, your
            team and their code review history.
          </li>
          <li>
            Add an experience. Give it the name players know it by. Linking the Roblox universe ID
            is optional.
          </li>
          <li>
            Install the shipLua plugin from <strong>Settings › Studio</strong>, open the place in
            Roblox Studio and press <strong>Connect</strong> in the shipLua panel. Confirm the “Is
            this you?” prompt in the web app. Using Rojo? Sync your project into Studio first.
          </li>
          <li>
            Press <strong>Check this place</strong> in the shipLua panel. The plugin sends the
            place’s scripts; the review lands on the game’s <strong>Code reviews</strong> page.
          </li>
          <li>
            Read the report. Findings are ranked by severity. Each one explains what was found, why
            it matters, where it is and how to fix it.
          </li>
          <li>
            Fix in Studio and press Check this place again. shipLua compares the new code review
            with the previous one: fixed issues are resolved, new ones are flagged, and issues that
            come back reopen.
          </li>
        </ol>

        <h2>Severity and confidence</h2>
        <p>
          <strong>Severity</strong> is the worst realistic outcome if the finding is real: players
          charged without receiving items or a backdoor is critical; lost progress or exploitable
          remotes is high; reliability and maintenance issues are medium or low.
        </p>
        <p>
          <strong>Confidence</strong> says how sure the rule is. High means the pattern is
          unambiguous. Medium and low mean the rule follows a heuristic that can be wrong, for
          example when logic lives in another module the rule cannot follow.
        </p>

        <h2>Triage</h2>
        <p>
          Mark a finding as <strong>acknowledged</strong> while you work on it,{' '}
          <strong>false positive</strong> if the rule is wrong for your code, or{' '}
          <strong>accepted risk</strong> if you have decided to live with it. Those decisions
          persist across code reviews and are recorded in the activity log with who made them.
        </p>
        <Callout title="Code reviews read; they never run">
          Scripts the plugin sends are parsed as text. Nothing is executed, and nothing is sent back
          to Roblox.
        </Callout>
      </Prose>
    </>
  );
}
