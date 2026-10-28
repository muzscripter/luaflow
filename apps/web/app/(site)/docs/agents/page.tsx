import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Agents' };

export default function AgentsDocs() {
  return (
    <>
      <PageHeader
        eyebrow="Run the studio"
        title="Agents"
        lead="Ask shipLua about your studio, or let a named agent check on a schedule. Both read as you, and both wait for a person."
      />
      <Prose className="mt-10">
        <h2>Brain</h2>
        <p>
          <strong>Brain</strong> in the sidebar is a conversation (orchestrator + specialist
          toolkits). It reads your tasks, updates, events and game metrics with your role, cites
          what it read, and drafts plans for you to accept. It never changes the game by itself.
          Only you can see your conversations.
        </p>

        <h2>Agents and approvals</h2>
        <p>
          <strong>Agents and approvals</strong> is where named agents live.{' '}
          <strong>New agent</strong> starts from a template:
        </p>
        <ul>
          <li>
            <strong>Studio watcher</strong> reads the briefing each day and says what needs a
            person.
          </li>
          <li>
            <strong>Update guard</strong> checks the next update’s tasks and blockers and says
            whether it can ship.
          </li>
          <li>
            <strong>Audit reviewer</strong> explains serious findings after a code review, and which
            have no task yet.
          </li>
          <li>
            <strong>Your own</strong> uses instructions you write, with the same limits.
          </li>
        </ul>
        <p>
          You choose what it may read, one experience or the whole studio, and a schedule: every
          hour, every day, every week, or only when someone runs it. It can stay read-only, or be
          allowed to propose tasks. Proposals wait on <strong>Approvals</strong> until a person
          accepts them. <strong>Runs</strong> lists what each run read and what it concluded. An
          agent acts with your role and never more.
        </p>
        <p>
          The <strong>Scheduled</strong> tab in <strong>Agents and approvals</strong> lists agents
          that check on their own, with the next run, and says how soon a due one starts.
        </p>
        <Callout title="A person still says yes">
          Agents can propose tasks, plans and events. Nothing is created, and nothing is published,
          until someone approves it.
        </Callout>
        <p>
          Coding agents in Claude Code, Cursor, VS Code or Codex are a different connection. Set
          those up under <Link href="/docs/ai-tools">AI, MCP and editors</Link>.
        </p>
      </Prose>
    </>
  );
}
