'use client';

import { Bot, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { PLUGIN_FOLDERS, installCommands } from '@/lib/studio';

/**
 * The three ways to install the Studio plugin: download the file, run the installer steps, or hand a
 * prompt to the member's own coding agent so it fetches and installs the file for them.
 */
export function PluginInstallOptions() {
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(
    () =>
      setOrigin(
        window.location.hostname === 'luaflow-web.onrender.com'
          ? 'https://shiplua.com'
          : window.location.origin,
      ),
    [],
  );
  if (!origin) return null;
  const commands = installCommands(origin);
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-2">
        <Button asChild size="sm" variant="primary">
          <a href={commands.download} download>
            <Download aria-hidden />
            Download shipLua.rbxmx
          </a>
        </Button>
        <p className="text-xs leading-5 text-fg-3">
          Save it in Studio’s Plugins folder:{' '}
          <code className="font-mono">{PLUGIN_FOLDERS.windows}</code> on Windows or{' '}
          <code className="font-mono">{PLUGIN_FOLDERS.mac}</code> on a Mac (in Studio: Plugins →
          Plugins Folder). Don’t open the file in Studio or drag it into a place: that adds it as a
          model instead of installing it.
        </p>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-fg-2">Or run the installer steps</p>
        <p className="text-xs text-fg-3">Windows (PowerShell): download, then run</p>
        <CopyBlock value={commands.windows} label="Windows install command" />
        <p className="text-xs leading-5 text-fg-3">
          Windows Security blocked the install? This can be a false positive. Keep Windows Security
          enabled. Check Protection history, update security definitions and retry the official
          download. If it stays blocked, contact shipLua support with the detection name.
        </p>
        <p className="text-xs text-fg-3">Mac (Terminal)</p>
        <CopyBlock value={commands.mac} label="Mac install command" />
      </div>
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-fg-2">
          <Bot aria-hidden className="size-3.5" />
          Or let your AI agent install it
        </p>
        <p className="text-xs text-fg-3">
          Paste this into Claude Code, Codex or Cursor on the computer that runs Studio. It
          downloads the plugin into the right folder for you.
        </p>
        <CopyBlock value={commands.agentPrompt} label="Install prompt for your agent" />
      </div>
    </div>
  );
}
