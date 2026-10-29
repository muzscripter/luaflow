import { cliInstallCommands } from '@luaflow/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CodeBlock } from '@/components/site/code-block';
import { Callout, PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = { title: 'Install help' };

const WINDOWS = cliInstallCommands('https://shiplua.com').windows;

export default function InstallHelp() {
  return (
    <>
      <PageHeader
        eyebrow="Tools"
        title="Install help"
        lead="What the shipLua CLI needs, and calm fixes for the things that most often get in the way."
      />
      <Prose className="mt-10">
        <h2>Installing on Windows takes two steps</h2>
        <p>
          The first command saves the installer to your temp folder and prints nothing. The second
          runs it and shows its progress. Paste both into PowerShell:
        </p>
        <CodeBlock label="Windows (PowerShell)" code={WINDOWS.both} />

        <h2 id="windows-security">Windows Security blocked the install</h2>
        <p>
          If you see <em>&ldquo;Access is denied&rdquo;</em> or <em>&ldquo;Threats found&rdquo;</em>{' '}
          after pasting a one-line command such as <code>irm … | iex</code>, nothing harmful
          happened. Windows Security is cautious about commands that download a script and run it
          straight from memory, whatever the script does, so it stops that install method. The
          shipLua installer is a short, readable script that only saves the CLI in your user folder.
        </p>
        <p>The fix is to save the installer first, then run the saved file:</p>
        <ol>
          <li>
            Open a new PowerShell window (Start menu, type <strong>PowerShell</strong>).
          </li>
          <li>
            Run <code>{WINDOWS.download}</code>. It prints nothing; that is expected.
          </li>
          <li>
            Run <code>{WINDOWS.run}</code>. It shows four steps and says when it is done.
          </li>
        </ol>
        <p>
          You can open the saved file in Notepad before step 3 to read it. Keep Windows Security
          turned on: it doesn&rsquo;t need to be paused or changed for this.
        </p>
        <Callout title="Still blocked?">
          Open{' '}
          <strong>Windows Security › Virus &amp; threat protection › Protection history</strong>,
          pick the shipLua entry and choose <strong>Allow on device</strong> only if it names{' '}
          <code>shiplua-install.ps1</code> from shiplua.com. Or write to us from the{' '}
          <Link href="/contact">contact page</Link> and we&rsquo;ll help.
        </Callout>

        <h2>Requirements</h2>
        <ul>
          <li>
            <strong>Node.js 20 or newer.</strong> Check with <code>node -v</code>. Get the LTS
            version from <a href="https://nodejs.org">nodejs.org</a>. The installer tells you if
            Node is missing or too old instead of failing quietly.
          </li>
          <li>
            <strong>Windows:</strong> PowerShell (built in).
          </li>
          <li>
            <strong>Roblox Studio:</strong> HTTP requests on, so the plugin can reach shipLua and
            the CLI on your computer (Studio asks the first time).
          </li>
        </ul>
        <p>
          There is no npm package: <code>npm i -g shiplua</code> does not exist. Use the commands
          above, or the ones in <Link href="/docs/ai-setup">Use your own AI tool</Link>.
        </p>
      </Prose>
    </>
  );
}
