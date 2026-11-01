import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AI_PATHS,
  WINDOWS_INSTALL_NOTE,
  cliInstallCommands,
  localMcpSnippets,
} from '@luaflow/contracts';
import { CodeBlock } from '@/components/site/code-block';
import { CopyCodeBlock } from '@/components/site/copy-code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';
import { WindowsSecurityHelp } from '@/components/site/windows-security-help';

export const metadata: Metadata = { title: 'Use your own AI tool' };

const INSTALL_MAC = `curl -fsSL https://shiplua.com/cli/install.sh | sh`;

const INSTALL_WINDOWS = cliInstallCommands('https://shiplua.com').windows.both;

const UNIX_SNIPPETS = localMcpSnippets('unix');
const WINDOWS_SNIPPETS = localMcpSnippets('windows');

const TOKEN = `# Only for funnel setup in project files and saving to your dashboard from the CLI:
shiplua login                         # approve the link it prints; or for CI:
export SHIPLUA_TOKEN=shiplua_...      # Settings > Studio > AI tools
export SHIPLUA_PROJECT_ID=...         # when your studio has more than one game`;

const ASKS = `Set up funnels with shipLua.
Check this place for bugs that lose purchases, then fix the worst one.
Is my shipLua plugin, SDK and CLI up to date?`;

export default function AiSetup() {
  return (
    <>
      <PageHeader
        eyebrow="Tools"
        title="Use your own AI tool"
        lead="Claude Code, Codex or Cursor can read the place open in Studio, set up funnels and propose changes. You approve every change in the shipLua panel first."
      />
      <Prose className="mt-10">
        <h2>Two ways to use AI with shipLua</h2>
        <ul>
          {AI_PATHS.map((path) => (
            <li key={path.id}>
              <strong>{path.title}.</strong> {path.does} {path.cost}
              {path.where ? <> {path.where}</> : null}
            </li>
          ))}
        </ul>
        <p>
          The steps below are for your own AI tool. Something not working? See{' '}
          <Link href="/docs/install-help">Install help</Link>.
        </p>

        <h2>The built-in assistant</h2>
        <p>
          In Studio, the shipLua panel&rsquo;s <strong>Agent</strong> tab has an assistant that runs
          on your own Anthropic API key or Claude token. Paste it in Settings and pick a model
          (Claude Opus 5.5, Sonnet 5.5 or Haiku 5.5). The key stays in Studio&rsquo;s plugin
          settings on your computer and is sent only to Anthropic, never to shipLua. The assistant
          reads the open place by itself, shows how much context it is using, and every change it
          proposes waits for your approval like the ones below.
        </p>
        <p>
          Ask it to &ldquo;set up shipLua in this game&rdquo; and it walks through the guided setup,
          saying what each step does first: connect the game, check your plan has room, install or
          update the SDK, set up funnels, then draft a first A/B test. Your own AI tool can follow
          the same guide (<code>setup_guide</code> in shiplua-mcp, <code>get_setup_guide</code> and
          the <code>set_up_game</code> prompt on shipLua MCP).
        </p>

        <h2>How it fits together</h2>
        <ul>
          <li>
            The <strong>shipLua CLI</strong> runs on your computer. Its <code>shiplua-mcp</code>{' '}
            command is an MCP server your AI tool starts.
          </li>
          <li>
            The <strong>shipLua plugin</strong> in Studio connects to the CLI on this computer only.
            Your AI tool reads the open place through it and sends changes back to it.
          </li>
          <li>
            Every reply from your AI tool arrives as one change: the plugin shows a diff of each
            edit and applies it as one undo step (Ctrl+Z undoes the whole reply).
          </li>
        </ul>

        <h2>1. Install the CLI</h2>
        <p>
          It needs Node.js 20 or newer (<code>node -v</code> shows yours; get it from{' '}
          <a href="https://nodejs.org">nodejs.org</a>).
        </p>
        <CopyCodeBlock label="macOS or Linux" code={INSTALL_MAC} />
        <CopyCodeBlock label="Windows (PowerShell)" code={INSTALL_WINDOWS} />
        <p>
          {WINDOWS_INSTALL_NOTE} Something not working? See{' '}
          <Link href="/docs/install-help">Install help</Link>.
        </p>
        <WindowsSecurityHelp />

        <h2>2. Add it to your AI tool</h2>
        <p>On macOS and Linux:</p>
        {UNIX_SNIPPETS.map((snippet) => (
          <CodeBlock
            key={snippet.client}
            label={`${snippet.client} · ${snippet.where}`}
            code={snippet.code}
          />
        ))}
        <p>
          On Windows, <code>shiplua-mcp</code> is a <code>.cmd</code> file, which AI tools start
          through <code>cmd /c</code>:
        </p>
        {WINDOWS_SNIPPETS.slice(0, 3).map((snippet) => (
          <CodeBlock
            key={snippet.client}
            label={`${snippet.client} (Windows) · ${snippet.where}`}
            code={snippet.code}
          />
        ))}
        <p>Claude Desktop, VS Code and other tools take the same command in their MCP settings.</p>
        <p>
          For your studio&rsquo;s numbers, tasks and experiments, also add shipLua MCP with a
          personal token (see <Link href="/docs/ai-tools">AI, MCP and editors</Link>).
        </p>

        <h2>3. Connect Studio</h2>
        <ol>
          <li>
            Start your AI tool, or run <code>shiplua bridge</code>. Either shows a code such as{' '}
            <code>BKFW-QPTM</code>.
          </li>
          <li>
            In Studio, open the shipLua panel, go to <strong>Agent</strong>, press{' '}
            <strong>Connect AI tools</strong> and enter the code. Allow HTTP requests to localhost
            when Studio asks.
          </li>
          <li>Pick how changes are approved (below). Manual is the default.</li>
        </ol>

        <h2>Approval modes</h2>
        <ul>
          <li>
            <strong>Manual</strong>: every change waits for you to press Approve.
          </li>
          <li>
            <strong>Accept edits</strong>: script edits apply right away; creating, deleting or
            changing anything else waits for you.
          </li>
          <li>
            <strong>Plan</strong>: nothing changes. Proposals stay in the panel to read.
          </li>
          <li>
            <strong>Auto</strong>: changes apply right away.
          </li>
        </ul>
        <Callout title="Purchases always wait for you">
          Any change that touches purchases (MarketplaceService, ProcessReceipt, purchase prompts)
          waits for your approval in every mode, with the exact code shown. shipLua&rsquo;s tools
          never publish your game or spend Robux.
        </Callout>

        <h2>Set up funnels</h2>
        <p>
          Ask your AI tool to &ldquo;set up funnels with shipLua&rdquo;. It works out how your code
          is edited, best first:
        </p>
        <ol>
          <li>
            <strong>Project files</strong> (Rojo or Argon, a <code>default.project.json</code> in
            the folder): the change goes into your files, since an edit made in Studio would be
            overwritten by the next sync. Wally projects get the SDK through <code>wally.toml</code>
            .
          </li>
          <li>
            <strong>Studio</strong>: through the shipLua plugin, as above.
          </li>
          <li>
            <strong>Copy and paste</strong>: each step&rsquo;s line and where it goes.
          </li>
        </ol>
        <p>
          shipLua proposes five steps: joins, does the main thing, gets a first reward, makes a
          first purchase, comes back the next day. You approve or edit them, then see every line it
          would add. It adds nothing until you say yes. It also records each developer product
          purchase once (by its <code>PurchaseId</code>) when your <code>ProcessReceipt</code> does
          not yet. The funnel appears on your dashboard straight away and shows &ldquo;waiting for
          first events&rdquo; until players reach it.
        </p>
        <p>
          In a project folder you can run the same flow without an AI tool:{' '}
          <code>shiplua setup funnel</code>. In Studio alone, use the plugin&rsquo;s{' '}
          <strong>Grow</strong> tab.
        </p>
        <CodeBlock label="Optional settings" code={TOKEN} />

        <h2>Updates</h2>
        <p>
          Ask &ldquo;is shipLua up to date?&rdquo; (the <code>check_update</code> tool). Your AI
          tool asks before it runs <code>shiplua update</code>, which updates the SDK in your
          project and the CLI; running it again changes nothing. Studio loads plugins when it
          starts, so a new plugin comes from its install link followed by a Studio restart.
        </p>

        <h2>Things to ask</h2>
        <CodeBlock label="Try" code={ASKS} />
      </Prose>
    </>
  );
}
