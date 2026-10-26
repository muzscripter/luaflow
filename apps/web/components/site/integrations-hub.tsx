import {
  Activity,
  Cloud,
  FolderTree,
  Plug,
  Puzzle,
  Sparkles,
  Terminal,
  type LucideIcon,
} from 'lucide-react';
import { LogoMark } from '@/components/brand';
import SpecularButton from '@/components/site/reactbits/SpecularButton';

/*
 * Integrations hub: ShipLua in the centre, the connections that work today around it. Every node
 * is a shipped integration; planned ones (GitHub push audits) stay off until they exist.
 */

type Node = { label: string; icon: LucideIcon; angle: number };

const NODES: Node[] = [
  { label: 'Studio plugin', icon: Puzzle, angle: -90 },
  { label: 'Open Cloud', icon: Cloud, angle: -30 },
  { label: 'Game analytics', icon: Activity, angle: 30 },
  { label: 'AI review', icon: Sparkles, angle: 90 },
  { label: 'Rojo folders', icon: FolderTree, angle: 150 },
  { label: 'Coding agents', icon: Terminal, angle: 210 },
];

/** Orbit radius as a percentage of the square stage. */
const ORBIT = 40;

const point = (angle: number, radius: number) => {
  const rad = (angle * Math.PI) / 180;
  return { x: 50 + radius * Math.cos(rad), y: 50 + radius * Math.sin(rad) };
};

function Orbit() {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[480px]">
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        className="absolute inset-0 size-full overflow-visible"
      >
        <circle
          cx="50"
          cy="50"
          r={ORBIT}
          fill="none"
          stroke="rgb(255 255 255 / 0.08)"
          strokeWidth="0.2"
        />
        <circle
          cx="50"
          cy="50"
          r="25"
          fill="none"
          stroke="rgb(255 255 255 / 0.06)"
          strokeWidth="0.2"
          strokeDasharray="0.8 1.2"
        />
        {NODES.map((node) => {
          const from = point(node.angle, 13);
          const to = point(node.angle, ORBIT - 6);
          return (
            <g key={node.label}>
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="rgb(255 255 255 / 0.07)"
                strokeWidth="0.25"
              />
              <line
                x1={to.x}
                y1={to.y}
                x2={from.x}
                y2={from.y}
                stroke="rgb(120 150 255 / 0.85)"
                strokeWidth="0.35"
                strokeLinecap="round"
                pathLength={1}
                className="site-hub-pulse"
                style={{ animationDelay: `${((node.angle + 90) / 360) * 4.8}s` }}
              />
            </g>
          );
        })}
      </svg>

      <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
        <div className="site-bezel flex size-24 items-center justify-center rounded-3xl p-0 sm:size-28">
          <LogoMark className="size-10 text-fg sm:size-12" />
        </div>
        <span className="mt-3 rounded-full bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] tracking-[0.2em] text-fg-3 uppercase ring-1 ring-white/[0.06]">
          ShipLua
        </span>
      </div>

      {NODES.map((node) => {
        const at = point(node.angle, ORBIT);
        const Icon = node.icon;
        return (
          <div
            key={node.label}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2"
            style={{ left: `${at.x}%`, top: `${at.y}%` }}
          >
            <span className="site-glass flex size-12 items-center justify-center rounded-2xl sm:size-14">
              <Icon className="size-5 text-fg-2" aria-hidden />
            </span>
            <span className="text-[11px] whitespace-nowrap text-fg-3 sm:text-xs">{node.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function IntegrationsHub() {
  return (
    <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
      <div className="site-reveal">
        <p className="t-eyebrow flex items-center gap-2">
          <Plug className="size-3.5" aria-hidden />
          Integrations
        </p>
        <h2 className="t-hero-2 mt-4 max-w-[14ch]">Every tool your studio runs, in one place.</h2>
        <p className="t-lead mt-5 max-w-[46ch]">
          Roblox Studio, Open Cloud, your Rojo project and the coding agent you already use all feed
          ShipLua, so findings, releases and numbers end up in front of the person who can act on
          them.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <SpecularButton
            href="/signup"
            size="sm"
            radius={10}
            baseColor="#3a3d4a"
            lineColor="#b9caff"
          >
            Connect your game
          </SpecularButton>
          <span className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm text-fg-2 ring-1 ring-white/[0.08]">
            <span aria-hidden className="size-1.5 rounded-full bg-ok" />
            {NODES.length} integrations, all live today
          </span>
        </div>
      </div>
      <div className="site-reveal">
        <Orbit />
      </div>
    </div>
  );
}
