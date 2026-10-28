import type { Metadata } from 'next';
import { CodeBlock } from '@/components/site/code-block';
import { MCP_TOOL_GROUPS } from '@/components/site/mcp-guide';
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
        lead="Ask about your game in plain words in shipLua, or from Claude Code, Cursor, VS Code and Codex while you write Luau."
      />
      <Prose className="mt-10">
        <h2>The assistant in shipLua</h2>
        <p>
          The assistant answers with numbers it fetched from your data, and says where they came
          from, the date range and how fresh they are. It can explain a change and propose tasks or
          experiments. People approve anything that would affect players.
        </p>
        <CodeBlock label="Things to ask" code={PROMPTS} />

        <h2>Your editor, through MCP</h2>
        <p>
          Settings &gt; Studio, under AI tools, creates a personal token and shows the one-line
          setup for <strong>Claude Code</strong>, <strong>Cursor</strong>, <strong>VS Code</strong>{' '}
          and <strong>Codex</strong>. The same tools are available there: studio context, tasks,
          Guardian findings, game metrics, analytics queries, funnels, retention, anomalies and
          experiments. A read token only reads; a drafting token can also propose tasks and draft
          experiments for a person to accept.
        </p>

        <h2>Set it up</h2>
        <ol>
          <li>
            In shipLua, open <strong>Settings &gt; Studio</strong> and, under{' '}
            <strong>AI tools</strong>, create a personal token. Pick read-only, or drafting if the
            agent should propose tasks, events and experiments.
          </li>
          <li>
            Copy the one-line setup for your agent and run it in your terminal, or paste it into
            your editor&rsquo;s MCP settings.
          </li>
          <li>
            Ask in plain words. The agent chooses the tools; you can also name one, for example
            &ldquo;use get_retention for the last 28 days&rdquo;.
          </li>
        </ol>

        <h2>The tools</h2>
        {MCP_TOOL_GROUPS.map((group) => (
          <div key={group.title}>
            <h3>{group.title}</h3>
            <p>
              {group.tools.map((tool, index) => (
                <span key={tool}>
                  {index > 0 ? ', ' : null}
                  <code>{tool}</code>
                </span>
              ))}
            </p>
          </div>
        ))}
        <p>
          Drafting tools need a drafting token and a developer role. Everything they make waits in
          shipLua for a person to accept it. Tokens can be revoked at any time.
        </p>

        <h2>Studio and Rojo workflows</h2>
        <ul>
          <li>
            The <strong>shipLua Studio plugin</strong> signs in with a code from the web app and
            sends scripts for review from inside Studio.
          </li>
          <li>
            <strong>Rojo</strong> projects can be uploaded as a folder for Guardian audits, and the
            SDK installs with <strong>Wally</strong> or Rojo.
          </li>
        </ul>

        <Callout title="Answers you can check">
          shipLua never lets AI write SQL or invent numbers. If data is missing or too thin, the
          assistant says so instead of guessing.
        </Callout>
      </Prose>
    </>
  );
}
