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
  const [sha, setSha] = useState<string | null>(null);
  useEffect(() => {
    setOrigin(
      window.location.hostname === 'luaflow-web.onrender.com'
        ? 'https://shiplua.com'
        : window.location.origin,
    );
    fetch('/studio/ShipLua.rbxmx/sha256', { cache: 'no-store' })
      .then((res) => (res.ok ? res.text() : null))
      .then((text) => setSha(text && /^[0-9a-f]{64}$/.test(text.trim()) ? text.trim() : null))
      .catch(() => setSha(null));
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
        {/* Same look in every theme: a fixed light button, not the themed primary. */}
        <Button
          asChild
          size="lg"
          variant={null}
          className="mt-4 w-full bg-[#f4f4f5] text-[#0a0a0b] hover:bg-white sm:w-auto"
        >
          <a ref={button} href="/studio/ShipLua.rbxmx" download="ShipLua.rbxmx">
            <Download aria-hidden />
            Download plugin
          </a>
        </Button>
        <p className="mt-2 text-xs text-fg-3">
          shipLua plugin file · ShipLua.rbxmx · no installer.
        </p>
        {sha ? (
          <p className="mt-2 text-xs text-fg-3">
            SHA-256: <code className="font-mono break-all text-fg-2">{sha}</code>
          </p>
        ) : null}
      </section>

      <section aria-labelledby="install-steps" className="space-y-4 text-fg-2">
        <h2 id="install-steps" className="font-medium text-fg">
          Install in 3 steps
        </h2>
        <ol className="space-y-4">
          <li className="space-y-2">
            <p className="font-medium text-fg">1. Put the file in your Plugins folder</p>
            <p>
              In Studio, open Plugins → Plugins Folder and drop the file in. Or copy it to one of
              these. Don’t open the file in Studio: that adds it as a model instead of installing
              it.
            </p>
            <p className="text-fg-3">Windows</p>
            <CopyBlock value={PLUGIN_FOLDERS.windows} label="Windows Plugins folder" />
            <p className="text-fg-3">Mac</p>
            <CopyBlock value={PLUGIN_FOLDERS.mac} label="Mac Plugins folder" />
          </li>
          <li className="space-y-1">
            <p className="font-medium text-fg">2. Restart Studio</p>
            <p>
              Close every Studio window and open it again. The shipLua panel opens by itself the
              first time; later it’s under Plugins → Open shipLua.
            </p>
          </li>
          <li className="space-y-1">
            <p className="font-medium text-fg">3. Press Connect</p>
            <p>
              Allow HTTP requests when Studio asks, then approve the code in your browser. No
              password or Roblox cookie goes through Studio.
            </p>
          </li>
        </ol>
      </section>

      <details className="group rounded-lg bg-surface p-4 hairline">
        <summary className="cursor-pointer font-medium text-fg">Use a command instead</summary>
        {commands ? (
          <div className="mt-3 space-y-2 text-fg-2">
            <p>Windows (PowerShell)</p>
            <CopyBlock value={commands.windows} label="Windows install command" scroll />
            <p>Mac (Terminal)</p>
            <CopyBlock value={commands.mac} label="Mac install command" scroll />
            <p>
              Or{' '}
              <a href={commands.download} download="ShipLua.rbxmx" className="underline">
                download the file
              </a>{' '}
              yourself and check it against the SHA-256 above.
            </p>
          </div>
        ) : null}
      </details>
    </div>
  );
}
