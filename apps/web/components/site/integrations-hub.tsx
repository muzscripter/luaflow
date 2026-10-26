import { Activity, Cloud, FolderTree, Plug, Puzzle, Sparkles, Terminal } from 'lucide-react';
import SpecularButton from '@/components/site/reactbits/SpecularButton';
import { PluginDock } from '@/components/site/showcase';

/*
 * Integrations: the connections that work today, next to the Studio plugin as it really looks.
 * Planned ones (GitHub push audits, Discord) stay off until they exist.
 */

const TOOLS = [
  { label: 'Studio plugin', icon: Puzzle },
  { label: 'Open Cloud', icon: Cloud },
  { label: 'Game analytics', icon: Activity },
  { label: 'AI review', icon: Sparkles },
  { label: 'Rojo folders', icon: FolderTree },
  { label: 'Coding agents', icon: Terminal },
];

export function IntegrationsHub() {
  return (
    <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,4fr)] lg:gap-20">
      <div className="site-reveal">
        <p className="t-eyebrow flex items-center gap-2">
          <Plug className="size-3.5" aria-hidden />
          Integrations
        </p>
        <h2 className="t-hero-2 mt-4 max-w-[14ch]">Every tool your studio runs, in one place.</h2>
        <p className="t-lead mt-5 max-w-[46ch]">
          Check the open place from Roblox Studio, read live numbers through Open Cloud, upload a
          Rojo project, or ask from the coding agent you already use.
        </p>
        <ul className="mt-7 flex max-w-[520px] flex-wrap gap-2">
          {TOOLS.map((tool) => (
            <li
              key={tool.label}
              className="inline-flex h-8 items-center gap-2 rounded-full bg-white/[0.03] px-3 text-xs text-fg-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]"
            >
              <tool.icon className="size-3.5 text-fg-3" aria-hidden />
              {tool.label}
            </li>
          ))}
        </ul>
        <div className="mt-8">
          <SpecularButton
            href="/signup"
            size="sm"
            radius={10}
            baseColor="#3a3d4a"
            lineColor="#b9caff"
            proximity={40}
            idleIntensity={0.2}
          >
            Connect your game
          </SpecularButton>
        </div>
      </div>
      <div className="site-reveal mx-auto w-full max-w-[360px]">
        <PluginDock />
        <p className="mt-3 text-center text-xs text-fg-3">
          The ShipLua plugin inside Roblox Studio. Sample place.
        </p>
      </div>
    </div>
  );
}
