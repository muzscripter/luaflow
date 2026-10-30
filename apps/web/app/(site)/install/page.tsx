import type { Metadata } from 'next';
import Link from 'next/link';
import { CopyCodeBlock } from '@/components/site/copy-code-block';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Install the CLI',
  description: 'Install the shipLua CLI, sign in, and connect Roblox Studio.',
};

const MAC = 'curl -fsSL https://shiplua.com/cli/install.sh | sh';
const WINDOWS =
  'irm https://shiplua.com/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1; if ($?) { powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1 }';

export default function InstallPage() {
  return (
    <div className="mx-auto min-w-0 max-w-5xl px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="shipLua CLI"
        title="Connect your terminal to Studio."
        lead="Install the CLI, sign in to your workspace, then connect the place open in Roblox Studio."
      />
      <Prose className="mt-10">
        <h2>1. Install</h2>
        <p>
          You need <a href="https://nodejs.org/">Node.js 20 or newer</a>. Run the command for your
          system in a terminal.
        </p>
        <CopyCodeBlock label="macOS / Linux" code={MAC} />
        <CopyCodeBlock label="Windows · PowerShell" code={WINDOWS} />
        <p>
          The installer checks the download checksum and adds <code>shiplua</code> and{' '}
          <code>shiplua-mcp</code> in <code>~/.shiplua/bin</code>. On macOS and Linux, follow its
          instructions to add that directory to your PATH. On Windows, open a new terminal.
        </p>
        <CopyCodeBlock label="Check the installation" code="shiplua --version" />

        <h2>2. Sign in</h2>
        <p>
          <Link href="/login">Sign in to shipLua</Link> in your browser. For chat, AI settings and
          funnel setup, create a personal token in <strong>Settings → Studio → AI tools</strong> and
          set <code>SHIPLUA_TOKEN</code> in your terminal. The{' '}
          <Link href="/docs/cli#authentication">CLI reference</Link> shows how. The local Studio
          bridge works without a token.
        </p>

        <h2>3. Connect Studio</h2>
        <p>
          Install the shipLua Studio plugin from your workspace&rsquo;s Studio settings, open your
          place, then run:
        </p>
        <CopyCodeBlock label="Start the local Studio bridge" code="shiplua bridge" />
        <ol>
          <li>
            In the shipLua panel, open <strong>Agent → Connect AI tools</strong>.
          </li>
          <li>Enter the code printed in your terminal.</li>
          <li>Allow HTTP requests to localhost when Studio asks. Leave the terminal running.</li>
        </ol>
        <p>
          To connect Claude Code, Codex or Cursor, follow{' '}
          <Link href="/docs/ai-setup">Use your own AI tool</Link>. Run either the bridge or the MCP
          server; one is enough.
        </p>
        <p>
          Next: <Link href="/docs/cli">Read the CLI reference</Link>.
        </p>
      </Prose>
    </div>
  );
}
