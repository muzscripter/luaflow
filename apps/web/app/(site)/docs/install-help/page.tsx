import {
  INSTALL_REQUIREMENTS,
  INSTALL_TROUBLESHOOTING,
  WINDOWS_SECURITY_HELP,
  cliInstallCommands,
} from '@luaflow/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { HelpList } from '@/components/onboarding/help-list';
import { CodeBlock } from '@/components/site/code-block';
import { PageHeader, Prose } from '@/components/site/prose';
import { WindowsSecurityHelp } from '@/components/site/windows-security-help';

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
          A one-line command that downloads a script and runs it straight from memory is what
          Windows Security is most cautious about, so shipLua uses the two steps above instead. The
          shipLua installer is a short, readable script that only saves the CLI in your user folder;
          you can open the saved file in Notepad before running it.
        </p>
        <WindowsSecurityHelp />

        <h2>Requirements</h2>
        <HelpList items={INSTALL_REQUIREMENTS} />

        <h2>Troubleshooting</h2>
        <HelpList
          items={INSTALL_TROUBLESHOOTING.filter(
            (item) => item.title !== WINDOWS_SECURITY_HELP.title,
          )}
        />
        <p>
          Still stuck? Write to us from the <Link href="/contact">contact page</Link>.
        </p>
      </Prose>
    </>
  );
}
