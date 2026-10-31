import type { ReactNode } from 'react';
import { BlurFade } from '@/components/site/fx/blur-fade';

/*
 * "Works with" logo cloud: the tools shipLua actually connects to today, under a slow spotlight
 * sweep. Only shipped integrations belong here; GitHub stays off until the push audits exist.
 */

type Tool = { name: string; mark: ReactNode };

function Mark({ src, label, wide = false }: { src: string; label: string; wide?: boolean }) {
  return (
    <span className="flex h-6 items-center gap-2.5">
      {/* Brand marks from svgl; the written name carries the meaning. */}
      <img
        loading="lazy"
        decoding="async"
        src={src}
        alt=""
        className="h-6 w-auto max-w-[7rem] object-contain"
      />
      {wide ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </span>
  );
}

const TOOLS: Tool[] = [
  { name: 'Roblox', mark: <Mark src="/logos/roblox.svg" label="Roblox" wide /> },
  { name: 'Rojo', mark: <span className="font-mono tracking-tight">rojo</span> },
  { name: 'Claude', mark: <Mark src="/logos/claude.svg" label="Claude" /> },
  { name: 'Codex', mark: <Mark src="/logos/openai.svg" label="Codex" /> },
  { name: 'Cursor', mark: <Mark src="/logos/cursor.svg" label="Cursor" /> },
];

export function LogoCloud() {
  return (
    <section className="mx-auto max-w-[1100px] px-4 pt-24 sm:px-6 md:pt-28">
      <BlurFade>
        <p className="text-center text-sm text-fg-3">
          Works with the tools your studio already uses
        </p>
      </BlurFade>
      <div className="site-logo-cloud relative mt-8">
        <ul className="relative z-10 flex flex-wrap items-center justify-center gap-x-12 gap-y-8 py-6 sm:gap-x-16">
          {TOOLS.map((tool, index) => (
            <li key={tool.name} className="flex h-8 items-center">
              <BlurFade
                delay={0.08 * index}
                className="flex h-8 items-center text-lg font-semibold tracking-[-0.02em] text-fg opacity-55 grayscale"
              >
                {tool.mark}
              </BlurFade>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
