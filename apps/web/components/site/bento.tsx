import type { ShowcaseGameDto } from '@luaflow/contracts';
import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { formatCompact, formatNumber } from '@/lib/format';

/*
 * The homepage bento and tools row. Each card is a small, honest piece of the product: sample
 * screens are labelled in the section, live numbers come from Roblox, and anything not built yet
 * says "Planned".
 */

function Card({
  title,
  body,
  href,
  status,
  children,
  className,
}: {
  title: string;
  body: string;
  href: string;
  status?: 'Planned' | 'In development';
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'group site-bezel site-spotlight flex flex-col transition-transform duration-300 ease-out hover:-translate-y-1',
        className,
      )}
    >
      <div className="site-bezel-inner relative min-h-[200px] flex-1 p-5">{children}</div>
      <div className="flex items-end justify-between gap-4 px-4 pt-4 pb-3">
        <div>
          <p className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-fg">
            {title}
            {status ? (
              <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-2xs font-normal text-fg-3">
                {status}
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 text-sm text-fg-3">{body}</p>
        </div>
        <ArrowRight
          className="mb-1 size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
          aria-hidden
        />
      </div>
    </Link>
  );
}

function GuardianMini() {
  const rows: [string, string, string][] = [
    ['Critical', 'bg-sev-critical', 'Products sold with no purchase handler'],
    ['High', 'bg-sev-high', 'Server applies a value sent by the client'],
    ['High', 'bg-sev-high', 'Player data has no session lock'],
    ['Medium', 'bg-sev-medium', 'DataStore requests are not wrapped in pcall'],
  ];
  return (
    <ul className="space-y-2">
      {rows.map(([level, dot, title]) => (
        <li
          key={title}
          className="flex items-center gap-3 rounded-lg bg-surface px-3 py-2.5 text-[13px] hairline"
        >
          <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
          <span className="w-14 shrink-0 text-2xs text-fg-3">{level}</span>
          <span className="truncate text-fg-2">{title}</span>
        </li>
      ))}
    </ul>
  );
}

function AgentMini() {
  const steps: [string, 'done' | 'wait' | 'todo'][] = [
    ['Observe', 'done'],
    ['Investigate', 'done'],
    ['Propose', 'done'],
    ['Approve', 'wait'],
    ['Execute', 'todo'],
  ];
  return (
    <div>
      <p className="text-[13px] text-fg">Why did Day 1 retention drop?</p>
      <ol className="mt-4 space-y-2.5">
        {steps.map(([name, state]) => (
          <li key={name} className="flex items-center gap-2.5 text-xs">
            <span
              aria-hidden
              className={cn(
                'flex size-4 items-center justify-center rounded-full',
                state === 'done' && 'bg-surface-3 text-fg-2',
                state === 'wait' && 'shadow-[inset_0_0_0_1.5px_var(--color-warn)]',
                state === 'todo' && 'shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
              )}
            >
              {state === 'done' ? <Check className="size-2.5" /> : null}
            </span>
            <span
              className={cn(
                state === 'todo' ? 'text-fg-4' : 'text-fg-2',
                state === 'wait' && 'text-warn',
              )}
            >
              {name}
              {state === 'wait' ? ', waiting for the owner' : ''}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ReleaseMini() {
  return (
    <div>
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="text-fg">Combat Update</span>
        <span className="text-2xs text-fg-3">Fri 30 Oct</span>
      </div>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-surface-3">
        <span className="w-[78%] bg-fg-2" />
      </div>
      <p className="mt-2 text-2xs text-fg-3">14 of 18 tasks ready</p>
      <ul className="mt-4 space-y-1.5 text-xs">
        {['Complete UI integration', 'Finish Yuta animations'].map((task) => (
          <li key={task} className="flex items-center gap-2 text-fg-2">
            <span aria-hidden className="size-1.5 rounded-full bg-warn" />
            {task}
          </li>
        ))}
      </ul>
    </div>
  );
}

function LiveOpsMini() {
  const lanes: [string, string, string][] = [
    ['Halloween Haunt', 'col-start-4 col-span-5', 'bg-fg'],
    ['Shop rotation', 'col-start-1 col-span-7', 'bg-fg-4'],
    ['Double XP', 'col-start-12 col-span-2', 'bg-fg-2'],
  ];
  return (
    <div className="space-y-3">
      {lanes.map(([name, span, tone]) => (
        <div key={name}>
          <p className="mb-1 text-2xs text-fg-3">{name}</p>
          <div className="grid grid-cols-14 gap-0.5">
            <span className={cn('h-2 rounded-full', span, tone)} />
          </div>
        </div>
      ))}
    </div>
  );
}

const HEALTH = [62, 58, 64, 60, 57, 66, 70, 52, 48, 46, 44, 41];

function HealthMini() {
  return (
    <div className="flex h-full flex-col justify-between">
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="text-fg">Server memory</span>
        <span className="text-2xs text-warn">Rising with server age</span>
      </div>
      <div className="mt-4 flex h-24 items-end gap-1">
        {HEALTH.map((h, i) => (
          <span
            key={i}
            className={cn('flex-1 rounded-sm', i >= 7 ? 'bg-fg-2' : 'bg-fg-4/60')}
            style={{ height: `${100 - h}%` }}
          />
        ))}
      </div>
    </div>
  );
}

function GameMini({ game }: { game: ShowcaseGameDto }) {
  const src = game.thumbnailUrl ?? game.iconUrl;
  return (
    <div className="absolute inset-0">
      {src ? (
        // Roblox serves artwork from its CDN; next/image would proxy it for no gain.
        <img src={src} alt="" className="size-full object-cover object-[center_20%]" />
      ) : null}
      <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.8),transparent_60%)]" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 text-white">
        <div>
          <p className="text-xs text-white/70">{game.studio}</p>
          <p className="text-xl font-semibold tracking-[-0.03em]">{game.name}</p>
        </div>
        <p className="text-right text-xs text-white/80">
          {game.playing !== null ? `${formatNumber(game.playing)} playing` : ''}
          <br />
          {game.visits !== null ? `${formatCompact(game.visits)} visits` : ''}
        </p>
      </div>
    </div>
  );
}

/** "More than audits": every module of the platform as one card each. */
export function ModuleBento({ game }: { game: ShowcaseGameDto | null }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6">
      <Card
        className="lg:col-span-3"
        title="Guardian audits"
        body="Every script checked against versioned rules"
        href="/#guardian"
      >
        <GuardianMini />
      </Card>
      {game ? (
        <Card
          className="lg:col-span-3"
          title="Your games, live"
          body="Players and visits straight from Roblox"
          href="/experiences"
        >
          <GameMini game={game} />
        </Card>
      ) : (
        <Card
          className="lg:col-span-3"
          title="Game health"
          body="Crashes, memory and frame rate from Roblox analytics"
          href="/#status"
        >
          <HealthMini />
        </Card>
      )}
      <Card
        className="lg:col-span-2"
        title="AI operations"
        body="Agents that investigate, then ask"
        href="/#ai-operations"
        status="In development"
      >
        <AgentMini />
      </Card>
      <Card
        className="lg:col-span-2"
        title="Releases"
        body="Tasks, blockers and readiness"
        href="/#studio"
        status="In development"
      >
        <ReleaseMini />
      </Card>
      <Card
        className="lg:col-span-2"
        title="LiveOps"
        body="Events and rotations on one calendar"
        href="/#liveops"
        status="Planned"
      >
        <LiveOpsMini />
      </Card>
    </div>
  );
}

function ToolCard({
  title,
  body,
  status,
  children,
}: {
  title: string;
  body: string;
  status: 'Available' | 'Planned';
  children: ReactNode;
}) {
  return (
    <div className="site-spotlight flex flex-col p-5">
      <div className="flex h-32 items-center justify-center rounded-xl bg-white/[0.02] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
        {children}
      </div>
      <p className="mt-4 flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em]">
        {title}
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-2xs font-normal',
            status === 'Available' ? 'bg-ok/10 text-ok' : 'bg-white/[0.06] text-fg-3',
          )}
        >
          {status}
        </span>
      </p>
      <p className="mt-1 text-sm leading-6 text-fg-3">{body}</p>
    </div>
  );
}

/** Where ShipLua shows up while you work. */
export function ToolsRow() {
  return (
    <div className="site-glass grid grid-cols-1 divide-y divide-white/[0.06] overflow-hidden sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
      <ToolCard
        title="AI review"
        body="A second pass over your riskiest scripts, powered by Claude. Opt in per upload."
        status="Available"
      >
        <div className="w-48 rounded-lg bg-surface p-3 text-[11px] shadow-pop">
          <p className="flex items-center gap-1.5 text-fg">
            <span aria-hidden className="size-1.5 rounded-full bg-fg-2" />
            Claude review
          </p>
          <p className="mt-2 leading-4 text-fg-2">
            Shop.server grants coins before the save succeeds.
          </p>
        </div>
      </ToolCard>
      <ToolCard
        title="Audit score"
        body="One number per audit, with the findings that move it, compared with the last run."
        status="Available"
      >
        <div className="flex w-48 items-center gap-3 rounded-lg bg-surface p-3 shadow-pop">
          <span className="flex size-11 items-center justify-center rounded-full font-semibold shadow-[inset_0_0_0_3px_var(--color-warn)]">
            70
          </span>
          <span className="text-[11px] leading-4">
            <span className="block text-fg">Audit score</span>
            <span className="text-fg-3">3 findings since last run</span>
          </span>
        </div>
      </ToolCard>
      <ToolCard
        title="Studio plugin"
        body="Check the open place and jump to each finding inside Roblox Studio."
        status="Available"
      >
        <div className="w-44 rounded-lg bg-surface p-2.5 text-2xs shadow-pop">
          <p className="text-fg">ShipLua</p>
          <p className="mt-2 rounded-md bg-fg px-2 py-1 text-center font-medium text-bg">
            Check this place
          </p>
          <p className="mt-2 text-sev-critical">3 critical findings</p>
        </div>
      </ToolCard>
      <ToolCard
        title="Your AI agent"
        body="Claude Code, Codex and Cursor read your tasks, releases and findings through MCP."
        status="Available"
      >
        <pre className="w-48 rounded-lg bg-surface p-3 font-mono text-[10px] leading-4 text-fg-2 shadow-pop">
          <span className="text-fg-3">shiplua</span> · list_findings
          {'\n'}
          <span className="text-ok">✓</span> 3 critical
          {'\n'}
          <span className="text-fg-3">shiplua</span> · list_tasks
          {'\n'}
          <span className="text-ok">✓</span> 4 due this week
        </pre>
      </ToolCard>
    </div>
  );
}
