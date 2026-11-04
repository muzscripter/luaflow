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
        <h2>Agents</h2>
        <p>
          <strong>Agents</strong> in the sidebar is your team of named Agents. Coordinators are
          pinned at the top; <strong>Brain</strong> is the default one, starred as the primary
          coordinator, and you can rename it or add more. Below them is every other Agent with its
          latest message. Each Agent reads your tasks, updates, events and game metrics with your
          role, cites what it read, and drafts plans for you to accept. It never changes the game by
          itself. Only you can see your chats.
        </p>
        <p>
          Open up to four chats side by side (Ctrl or ⌘ click an Agent, or the split button on the
          Team list). Agents can message each other: the message shows in the receiving chat as{' '}
          <em>Message sent from</em> and the sender’s name. <strong>All Agents on</strong> stops
          every Agent at once; Approvals keep working while they are stopped.
        </p>
        <p>
          Agents run on shipLua-hosted AI, which comes with Pro and up and with beta access. On
          Individual they don&rsquo;t run, and scheduled Agents are paused until the studio
          upgrades; they pick up again on their next run. For AI on Individual, put your own
          Anthropic key in the Studio plugin&rsquo;s Agent tab, or connect your own AI tool through
          the hosted MCP.
        </p>

        <h2>Approvals and runs</h2>
        <p>
          <strong>Approvals and runs</strong> is where scheduled agents live.{' '}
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
            <strong>Code review reader</strong> explains serious findings after a code review, and
            which have no task yet.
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
          The <strong>Scheduled</strong> tab in <strong>Approvals and runs</strong> lists agents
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
