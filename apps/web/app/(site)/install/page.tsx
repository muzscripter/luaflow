import type { Metadata } from 'next';
import Link from 'next/link';
import { CopyCodeBlock } from '@/components/site/copy-code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';
import { cliCommands } from '@/lib/cli-install';
import { siteUrl } from '@/lib/site-url';
import { installCommands } from '@/lib/studio';

export const metadata: Metadata = {
  title: 'Install shipLua',
  description:
    'Two ways to use shipLua: the Roblox Studio plugin, and the optional CLI for your terminal and AI tools. What each needs, including Node.js 20 for the CLI.',
};

export default function InstallPage() {
  const site = siteUrl();
  const cli = cliCommands(site);
  const plugin = installCommands(site);
  return (
    <div className="mx-auto min-w-0 max-w-5xl px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Install"
        title="Two ways to use shipLua."
        lead="The Studio plugin is all most people need. The CLI is optional, for working from a terminal or with Claude Code, Codex or Cursor."
      />
      <Prose className="mt-10">
        <h2 id="choose">Which one?</h2>
        <ul>
          <li>
            <strong>Studio plugin</strong> (start here). A panel inside Roblox Studio: check the
            place, fix problems, set up funnels and A/B tests, see your Agents. Needs only Roblox
            Studio. <a href="#plugin">Install the plugin</a>.
          </li>
          <li>
            <strong>shipLua CLI</strong> (optional). The same help from a terminal, plus a bridge so
            your own AI tool can work in Studio. Needs Node.js 20 or newer and the Pro plan or beta
            access. <a href="#cli">Install the CLI</a>.
          </li>
        </ul>
        <p>You can use both. The CLI does not replace the plugin.</p>

        <h2 id="plugin">Studio plugin</h2>
        <p>
          <strong>1. Install.</strong> Close Roblox Studio, then run the command for your computer.
          It saves the plugin in Studio&rsquo;s plugins folder.
        </p>
        <CopyCodeBlock label="Windows · PowerShell (two lines)" code={plugin.windows} />
        <CopyCodeBlock label="macOS · Terminal" code={plugin.mac} />
        <p>
          Prefer a file? <Link href="/download">Download the plugin</Link> and save it in{' '}
          <code>%LOCALAPPDATA%\Roblox\Plugins</code> (Windows) or{' '}
          <code>~/Documents/Roblox/Plugins</code> (Mac).
        </p>
        <p>
          <strong>2. Open Studio.</strong> The shipLua panel opens by itself the first time. Later,
          find it under <strong>Plugins › Open shipLua</strong>. Its title shows the version.
        </p>
        <p>
          <strong>3. Sign in.</strong> Press Sign in in the panel and approve the short code on the
          website. Choose Allow when Studio asks about HTTP requests.
        </p>
        <Callout title="The panel is empty or says it could not start">
          <p>
            Close every Studio window, run the install command again, then open Studio. If it still
            fails, the panel shows the reason: send that text to support@shiplua.com.
          </p>
        </Callout>

        <h2 id="cli">shipLua CLI</h2>
        <p>
          <strong>1. Get Node.js 20 or newer.</strong> The CLI runs on Node.js. Check whether you
          have it:
        </p>
        <CopyCodeBlock label="Any terminal" code="node --version" />
        <p>
          If it says v20 or higher, skip to step 2. If the command is not found or the number is
          lower, install the LTS version:
        </p>
        <CopyCodeBlock label="Windows · PowerShell" code="winget install OpenJS.NodeJS.LTS" />
        <CopyCodeBlock label="macOS · Terminal (with Homebrew)" code="brew install node" />
        <p>
          No winget or Homebrew? Use the LTS installer from{' '}
          <a href="https://nodejs.org/">nodejs.org</a>. Afterwards, open a <em>new</em> terminal
          window so it finds <code>node</code>, and check <code>node --version</code> again.
        </p>

        <p>
          <strong>2. Install the CLI.</strong>
        </p>
        <CopyCodeBlock label="Windows · PowerShell (two lines)" code={cli.windows} />
        <CopyCodeBlock label="macOS / Linux" code={cli.mac} />
        <p>
          The installer checks the download&rsquo;s checksum and adds <code>shiplua</code> and{' '}
          <code>shiplua-mcp</code> in <code>~/.shiplua/bin</code>. On Windows, open a new terminal.
          On macOS and Linux, it tells you the one line that adds it to your PATH.
        </p>

        <p>
          <strong>3. Sign in.</strong> Run <code>shiplua</code>. The first time, it prints a link;
          open it and approve. Signing the CLI in needs the Pro plan or up, or beta access.
        </p>
        <CopyCodeBlock label="Start the CLI" code="shiplua" />

        <p>
          <strong>4. Connect Studio.</strong> With Studio open and the plugin installed, run{' '}
          <code>shiplua bridge</code>, then enter the code it prints in the shipLua panel under{' '}
          <strong>Settings › Your AI tool</strong>. Leave the terminal running. To use Claude Code,
          Codex or Cursor instead, see <Link href="/docs/ai-setup">Use your own AI tool</Link>.
        </p>
        <CopyCodeBlock label="Connect Studio" code="shiplua bridge" />
        <p>
          Keep everything current with <code>shiplua update</code>, run inside your game&rsquo;s
          project folder so it can update the SDK there too. Something not working? See{' '}
          <Link href="/docs/install-help">Install help</Link> or the{' '}
          <Link href="/docs/cli">CLI reference</Link>.
        </p>
      </Prose>
    </div>
  );
}
