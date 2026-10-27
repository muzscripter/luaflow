import type { Metadata } from 'next';
import { CodeBlock } from '@/components/site/code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'AI, MCP and editors' };

const PROMPTS = `How did day 1 retention change after our last update?
Where do new players drop out of the tutorial?
Propose an A/B test to improve the shop conversion.
Which game passes earned the most this month?`;

export default function AiTools() {
  return (
    <>
      <PageHeader
        eyebrow="Tools"
        title="AI, MCP and editors"
        lead="Ask about your game in plain words in ShipLua, or from Claude Code, Cursor, VS Code and Codex while you write Luau."
      />
      <Prose className="mt-10">
        <h2>The assistant in ShipLua</h2>
        <p>
          The assistant answers with numbers it fetched from your data, and says where they came
          from, the date range and how fresh they are. It can explain a change and propose tasks or
          experiments. People approve anything that would affect players.
        </p>
        <CodeBlock label="Things to ask" code={PROMPTS} />

        <h2>Your editor, through MCP</h2>
        <p>
          Settings &gt; AI tools creates a personal token and shows the one-line setup for{' '}
          <strong>Claude Code</strong>, <strong>Cursor</strong>, <strong>VS Code</strong> and{' '}
          <strong>Codex</strong>. The same tools are available there: studio context, tasks,
          Guardian findings, game metrics, analytics queries, funnels, retention, anomalies and
          experiments. A read token only reads; a drafting token can also propose tasks and draft
          experiments for a person to accept.
        </p>

        <h2>Studio and Rojo workflows</h2>
        <ul>
          <li>
            The <strong>ShipLua Studio plugin</strong> signs in with a code from the web app and
            sends scripts for review from inside Studio.
          </li>
          <li>
            <strong>Rojo</strong> projects can be uploaded as a folder for Guardian audits, and the
            SDK installs with <strong>Wally</strong> or Rojo.
          </li>
        </ul>

        <Callout title="Answers you can check">
          ShipLua never lets AI write SQL or invent numbers. If data is missing or too thin, the
          assistant says so instead of guessing.
        </Callout>
      </Prose>
    </>
  );
}
