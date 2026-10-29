'use client';

import {
  AI_PATHS,
  INSTALL_REQUIREMENTS,
  cliInstallCommands,
  INSTALL_TROUBLESHOOTING,
  WINDOWS_INSTALL_NOTE,
  localMcpSnippets,
  type AiPathId,
  type Shell,
} from '@luaflow/contracts';
import { Bot, Terminal } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CopyBlock } from '@/components/ui/copy-field';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { HelpList } from './help-list';

const SHELLS = [
  { value: 'windows', label: 'Windows' },
  { value: 'unix', label: 'Mac / Linux' },
] as const;

/**
 * "Connect your AI": pick one of two paths, each with what it does and whose usage it spends.
 * The own-tool path shows the CLI install for this computer and the MCP settings per AI tool.
 * Shown in the dashboard tour and as the empty state of the AI tools page.
 */
export function ConnectAiStep({ origin = 'https://shiplua.com' }: { origin?: string }) {
  const [path, setPath] = useState<AiPathId>('own_tool');
  const [shell, setShell] = useState<Shell>('unix');
  const [client, setClient] = useState(0);
  useEffect(() => {
    if (/Windows/i.test(navigator.userAgent)) setShell('windows');
  }, []);
  const install = cliInstallCommands(origin);
  const snippets = localMcpSnippets(shell);
  const snippet = snippets[client] ?? snippets[0];

  return (
    <div className="space-y-4 text-sm">
      <div role="radiogroup" aria-label="How do you want to use AI?" className="grid gap-2">
        {AI_PATHS.map((option) => {
          const Icon = option.id === 'own_tool' ? Terminal : Bot;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={path === option.id}
              onClick={() => setPath(option.id)}
              className={cn(
                'rounded-lg bg-bg-subtle p-3 text-left hairline transition-colors hover:bg-surface-2',
                path === option.id && 'bg-surface-2 shadow-[0_0_0_1px_var(--color-accent)]',
              )}
            >
              <span className="flex items-center gap-2 font-medium text-fg">
                <Icon className="size-4 text-brand" aria-hidden />
                {option.title}
              </span>
              <span className="mt-1 block text-xs leading-5 text-fg-2">{option.does}</span>
              <span className="mt-1 block text-xs leading-5 text-fg-3">{option.cost}</span>
            </button>
          );
        })}
      </div>

      {path === 'own_tool' ? (
        <div className="space-y-3">
          <SegmentedTabs tabs={SHELLS} value={shell} onChange={setShell} label="Your computer" />
          <div>
            <p className="font-medium text-fg">1. Install the shipLua CLI</p>
            {shell === 'windows' ? (
              <>
                <p className="mt-1 text-xs text-fg-3">PowerShell. {WINDOWS_INSTALL_NOTE}</p>
                <CopyBlock
                  value={install.windows.both}
                  label="Copy the Windows install"
                  className="mt-2"
                />
              </>
            ) : (
              <CopyBlock value={install.mac} label="Copy the install command" className="mt-2" />
            )}
          </div>
          <div>
            <p className="font-medium text-fg">2. Add it to your AI tool</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {snippets.map((item, index) => (
                <button
                  key={item.client}
                  type="button"
                  aria-pressed={index === client}
                  onClick={() => setClient(index)}
                  className={cn(
                    'h-7 rounded-md px-2.5 text-xs text-fg-2 hover:text-fg',
                    index === client ? 'bg-surface-3 text-fg hairline' : 'hover:bg-surface-2',
                  )}
                >
                  {item.client}
                </button>
              ))}
            </div>
            {snippet ? (
              <>
                <p className="mt-2 text-xs text-fg-3">{snippet.where}</p>
                <CopyBlock
                  value={snippet.code}
                  label={`Copy for ${snippet.client}`}
                  className="mt-1"
                />
              </>
            ) : null}
          </div>
          <div>
            <p className="font-medium text-fg">3. Connect Studio</p>
            <p className="mt-1 text-fg-2">
              Start your AI tool (or run <code className="font-mono">shiplua bridge</code>), then
              enter the code it shows in the shipLua panel › Agent › Connect AI tools.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-lg bg-bg-subtle p-3 text-fg-2 hairline">
          <p>{AI_PATHS.find((p) => p.id === 'shiplua_chat')?.comingSoon}</p>
          <p className="mt-2 text-xs text-fg-3">
            Your key stays in Studio’s plugin settings on your computer and goes only to Anthropic.
          </p>
        </div>
      )}

      <details className="rounded-lg bg-bg-subtle p-3 hairline">
        <summary className="cursor-pointer text-xs font-medium text-fg-2">
          Requirements and troubleshooting
        </summary>
        <HelpList items={INSTALL_REQUIREMENTS} compact className="mt-3" />
        <HelpList items={INSTALL_TROUBLESHOOTING} compact className="mt-4" />
        <p className="mt-3 text-xs text-fg-3">
          More in{' '}
          <Link href="/docs/install-help" className="underline underline-offset-4">
            Install help
          </Link>
          .
        </p>
      </details>
    </div>
  );
}
