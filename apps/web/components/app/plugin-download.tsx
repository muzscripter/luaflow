'use client';

import { RELEASES } from '@luaflow/contracts';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { PLUGIN_FOLDERS, installCommands } from '@/lib/studio';

/**
 * The plugin download: one big button, the version, where the file goes and three steps. Links
 * to `#download` land on the button and focus it. Used on the public page and inside the app.
 */
export function PluginDownload() {
  const button = useRef<HTMLAnchorElement>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => {
    setOrigin(
      window.location.hostname === 'luaflow-web.onrender.com'
        ? 'https://shiplua.com'
        : window.location.origin,
    );
    if (window.location.hash === '#download') {
      button.current?.scrollIntoView({ block: 'center' });
      button.current?.focus({ preventScroll: true });
    }
  }, []);
  const commands = origin ? installCommands(origin) : null;
  return (
    <div className="space-y-8 text-sm">
      <section
        id="download"
        aria-labelledby="download-title"
        className="scroll-mt-24 rounded-lg bg-surface p-5 hairline sm:p-6"
      >
        <h2 id="download-title" className="text-base font-semibold tracking-tight text-fg">
          shipLua for Roblox Studio
        </h2>
        <p className="mt-1 text-fg-2">Version {RELEASES.studioPlugin} · Windows and Mac</p>
        <Button asChild size="lg" variant="primary" className="mt-4 w-full sm:w-auto">
          <a ref={button} href="/studio/ShipLua.rbxmx" download="ShipLua.rbxmx">
            <Download aria-hidden />
            Download plugin
          </a>
        </Button>
        <p className="mt-2 text-xs text-fg-3">ShipLua.rbxmx · a small file, no installer.</p>
      </section>

      <section aria-labelledby="install-steps" className="space-y-3">
        <h2 id="install-steps" className="font-medium text-fg">
          Install in 3 steps
        </h2>
        <ol className="space-y-3">
          <li>
            <p className="font-medium text-fg">1. Put the file in your Plugins folder</p>
            <p className="mt-0.5 text-xs leading-5 text-fg-3">
              In Studio, open Plugins → Plugins Folder and drop the file in. Or copy it to{' '}
              <code className="font-mono break-all">{PLUGIN_FOLDERS.windows}</code> on Windows or{' '}
              <code className="font-mono break-all">{PLUGIN_FOLDERS.mac}</code> on a Mac. Don’t open
              the file in Studio: that adds it as a model instead of installing it.
            </p>
          </li>
          <li>
            <p className="font-medium text-fg">2. Restart Studio</p>
            <p className="mt-0.5 text-xs leading-5 text-fg-3">
              Close every Studio window and open it again. The shipLua panel opens by itself the
              first time; later it’s under Plugins → Open shipLua.
            </p>
          </li>
          <li>
            <p className="font-medium text-fg">3. Press Connect</p>
            <p className="mt-0.5 text-xs leading-5 text-fg-3">
              Allow HTTP requests when Studio asks, then approve the code in your browser. No
              password or Roblox cookie goes through Studio.
            </p>
          </li>
        </ol>
      </section>

      <section aria-labelledby="one-line" className="space-y-2">
        <h2 id="one-line" className="font-medium text-fg">
          Or install with one command
        </h2>
        {commands ? (
          <>
            <p className="text-xs text-fg-3">Windows (PowerShell)</p>
            <CopyBlock value={commands.windows} label="Windows install command" />
            <p className="text-xs text-fg-3">Mac (Terminal)</p>
            <CopyBlock value={commands.mac} label="Mac install command" />
          </>
        ) : null}
      </section>
    </div>
  );
}
