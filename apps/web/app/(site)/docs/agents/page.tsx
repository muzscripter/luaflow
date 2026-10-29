import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Brain' };

export default function AgentsDocs() {
  return (
    <>
      <PageHeader
        eyebrow="Run the studio"
        title="Brain"
        lead="Ask shipLua about your studio, or let a scheduled Brain check on a schedule. Both read as you, and both wait for a person."
      />
      <Prose className="mt-10">
        <h2>Brain</h2>
        <p>
          <strong>Brain</strong> in the sidebar is a conversation. It reads your tasks, updates,
          events and game metrics with your role, cites what it read, and drafts plans for you to
          accept. It never changes the game by itself. Only you can see your conversations.
        </p>

        <h2>Brain and approvals</h2>
        <p>
          <strong>Brain and approvals</strong> is where scheduled Brain runs live.{' '}
          <strong>New Brain</strong> starts from a template:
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
          scheduled Brain acts with your role and never more.
        </p>
        <p>
          The <strong>Scheduled</strong> tab in <strong>Brain and approvals</strong> lists scheduled
          Brain runs that check on their own, with the next run, and says how soon a due one starts.
        </p>
        <Callout title="A person still says yes">
          Brain can propose tasks, plans and events. Nothing is created, and nothing is published,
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
