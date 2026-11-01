import type { Metadata } from 'next';
import Link from 'next/link';
import { CopyCodeBlock } from '@/components/site/copy-code-block';
import { PageHeader, Prose } from '@/components/site/prose';
import { DEFAULT_SITE_URL } from '@/lib/site-url';

export const metadata: Metadata = {
  title: 'CLI reference',
  description: 'Commands, authentication and environment settings for the shipLua CLI.',
};

// Keep this reference aligned with apps/cli/src/main.ts and config.ts.
export default function CliReferencePage() {
  return (
    <>
      <PageHeader
        eyebrow="Tools"
        title="CLI reference"
        lead="Work with your game from the terminal, connect Studio to an AI tool, and set up tracking in project files."
      />
      <Prose className="mt-10">
        <p>
          Start with <Link href="/install#cli">Install the CLI</Link>. The CLI needs Node.js 20 or
          newer; that page shows how to get it. Run project commands from your Rojo or Argon project folder.
        </p>
        <p>
          The CLI comes with the Pro plan and up, and with beta access on any plan. On Individual,
          signing the CLI in is turned down with an upgrade message; the Studio plugin, and the
          hosted MCP for Claude Code, Codex and Cursor, keep working.
        </p>

        <h2 id="authentication">Authentication</h2>
        <p>
          Run <code>shiplua</code> (or <code>shiplua login</code>). It prints a link; open it in
          your browser and approve. The sign-in is saved on this computer and shows up in{' '}
          <strong>Settings → Studio → AI tools</strong>, where you can revoke it.{' '}
          <code>shiplua logout</code> signs out.
        </p>
        <p>
          For CI or a shared machine, set a personal token from the same settings page instead:
        </p>
        <CopyCodeBlock label="macOS / Linux" code={'export SHIPLUA_TOKEN=shiplua_your_token'} />
        <CopyCodeBlock label="PowerShell" code={'$env:SHIPLUA_TOKEN = "shiplua_your_token"'} />
        <p>
          Keep tokens private. The local bridge and local Studio tools over MCP work signed out;
          chat, AI settings, saving funnels and MCP tools that read or save studio data need you
          signed in.
        </p>

        <h2 id="chat">shiplua chat [question]</h2>
        <p>
          Start an interactive terminal agent, or pass a question. It uses your selected AI mode and
          checks your plan&rsquo;s access first. In interactive chat, type <code>/exit</code> or{' '}
          <code>/quit</code> to leave. Studio tools require the plugin connection; chat prints a
          connection code when it starts its local agent.
        </p>
        <CopyCodeBlock
          label="Ask about your game"
          code={'shiplua chat "Is my shipLua SDK up to date?"'}
        />

        <h2 id="ai">shiplua ai</h2>
        <p>Show your AI mode, plan, remaining credits and whether chat is available.</p>
        <h3>shiplua ai use own | shiplua ai use credits</h3>
        <p>
          Change the AI mode shared with your dashboard. Own mode uses{' '}
          <code>ANTHROPIC_API_KEY</code>, or hands off to the AI CLI named by{' '}
          <code>SHIPLUA_AI_CLI</code>. Credits mode uses your shipLua credits.
        </p>
        <CopyCodeBlock label="Choose an AI mode" code={'shiplua ai use own\nshiplua ai'} />

        <h2 id="mcp">shiplua mcp</h2>
        <p>
          Start the MCP server over standard input and output for Claude Code, Codex or Cursor.{' '}
          <code>shiplua-mcp</code> is the equivalent installed command. It also starts the local
          Studio bridge and prints the connection code to standard error. See{' '}
          <Link href="/docs/ai-setup">AI tool setup</Link> for editor configuration.
        </p>

        <h2 id="bridge">shiplua bridge</h2>
        <p>
          Start the bridge on <code>127.0.0.1:47615</code> and show a connection code. In Studio,
          open <strong>shipLua → Agent → Connect AI tools</strong> and enter it. Leave this process
          running. Use either <code>shiplua bridge</code> or <code>shiplua mcp</code>; they use the
          same port. If the port is busy, close the other process or set the same alternate port in
          the CLI and plugin.
        </p>

        <h2 id="setup-funnel">shiplua setup funnel</h2>
        <p>
          In a Rojo or Argon folder containing <code>default.project.json</code>, plan funnel
          tracking, choose steps and preview file changes before approving them. It can add or
          update the SDK, backs up changed files, and saves the funnel to your dashboard. Set{' '}
          <code>SHIPLUA_PROJECT_ID</code> when your studio has more than one game.
          <code> shiplua setup funnels</code> is an alias.
        </p>

        <h2 id="update">shiplua update</h2>
        <p>
          Check and update the SDK in the current folder and this CLI, then report the Studio plugin
          version last seen by the bridge. A plugin update uses its install link and a Studio
          restart. The command does not update the installed Studio plugin itself.
        </p>

        <h2 id="help">Help and version</h2>
        <ul>
          <li>
            <code>shiplua</code>, <code>shiplua help</code>, <code>shiplua --help</code> or{' '}
            <code>shiplua -h</code>: show command help.
          </li>
          <li>
            <code>shiplua --version</code>, <code>shiplua -v</code> or <code>shiplua version</code>:
            print the installed CLI version.
          </li>
        </ul>

        <h2 id="environment">Environment settings</h2>
        <dl className="divide-y divide-line border-y border-line [&_dd]:mt-1 [&_dd]:text-fg-2 [&_div]:py-4">
          <div>
            <dt>
              <code>SHIPLUA_TOKEN</code>
            </dt>
            <dd>Personal token for authenticated studio requests.</dd>
          </div>
          <div>
            <dt>
              <code>SHIPLUA_PROJECT_ID</code>
            </dt>
            <dd>
              Experience UUID. Funnel setup selects the only game automatically when this is unset.
            </dd>
          </div>
          <div>
            <dt>
              <code>SHIPLUA_URL</code>
            </dt>
            <dd>
              Site origin. Default: <code>{DEFAULT_SITE_URL}</code>.
            </dd>
          </div>
          <div>
            <dt>
              <code>SHIPLUA_BRIDGE_PORT</code>
            </dt>
            <dd>
              Local bridge port, 1025–65535. Default: <code>47615</code>.
            </dd>
          </div>
          <div>
            <dt>
              <code>SHIPLUA_HOME</code>
            </dt>
            <dd>
              Bridge key, update state and backups directory. Default: <code>~/.shiplua</code>.
            </dd>
          </div>
          <div>
            <dt>
              <code>ANTHROPIC_API_KEY</code>
            </dt>
            <dd>Your key for own AI mode, sent only to Anthropic.</dd>
          </div>
          <div>
            <dt>
              <code>SHIPLUA_AI_CLI</code>
            </dt>
            <dd>
              Existing AI CLI to use in own mode, for example <code>claude</code>.
            </dd>
          </div>
          <div>
            <dt>
              <code>SHIPLUA_MODEL</code>
            </dt>
            <dd>
              Own-key model. Default: <code>claude-opus-5-5</code>.
            </dd>
          </div>
        </dl>
      </Prose>
    </>
  );
}
