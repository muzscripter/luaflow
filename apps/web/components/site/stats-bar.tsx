import type { ShowcaseResponse } from '@luaflow/contracts';
import { Boxes, Eye, FileLock2, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { formatCompact, formatNumber } from '@/lib/format';

interface Cell {
  icon: LucideIcon;
  value: string;
  label: string;
  live?: boolean;
}

/**
 * The bar under the hero. Live numbers come from games listed with permission; counts of games
 * and studios only appear once there is more than one of each, so the bar never reads "1 studio".
 */
export function StatsBar({
  showcase,
  ruleCount,
}: {
  showcase: ShowcaseResponse | null;
  ruleCount: number;
}) {
  const cells: Cell[] = [];
  if (showcase && showcase.totals.playing !== null) {
    cells.push({
      icon: Users,
      value: formatNumber(showcase.totals.playing),
      label: 'Playing LuaFlow games right now',
      live: true,
    });
  }
  if (showcase && showcase.totals.visits !== null) {
    cells.push({
      icon: Eye,
      value: formatCompact(showcase.totals.visits),
      label: 'Total visits',
    });
  }
  if (showcase && showcase.games.length > 1) {
    cells.push({ icon: Boxes, value: formatNumber(showcase.games.length), label: 'Experiences' });
  }
  if (showcase && showcase.studios.length > 1) {
    cells.push({ icon: Users, value: formatNumber(showcase.studios.length), label: 'Studios' });
  }
  const facts: Cell[] = [
    { icon: ShieldCheck, value: String(ruleCount), label: 'Guardian rules on every audit' },
    { icon: FileLock2, value: '0 bytes', label: 'Of your source kept after a check' },
  ];
  for (const fact of facts) {
    if (cells.length < 4) {
      cells.push(fact);
    }
  }

  return (
    <section aria-label="LuaFlow in numbers" className="mx-auto max-w-[1240px] px-4 sm:px-6">
      <dl className="grid grid-cols-2 overflow-hidden rounded-2xl bg-surface/80 shadow-[0_0_0_1px_rgb(255_255_255/0.08)] backdrop-blur-sm lg:grid-cols-4">
        {cells.map((cell, index) => (
          <div
            key={cell.label}
            className={
              'flex items-center gap-4 px-4 py-7 sm:px-6 ' +
              (index % 2 === 1 ? 'border-l border-line ' : '') +
              (index >= 2 ? 'border-t border-line lg:border-t-0 ' : '') +
              (index === 2 ? 'lg:border-l ' : '')
            }
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-2 hairline">
              <cell.icon className="size-4.5" aria-hidden />
            </span>
            <div className="flex min-w-0 flex-col-reverse">
              <dt className="mt-1.5 text-xs leading-4 text-fg-3">{cell.label}</dt>
              <dd className="flex items-center gap-2 text-2xl leading-none font-semibold tracking-[-0.03em] text-fg tabular-nums sm:text-[1.75rem]">
                {cell.value}
                {cell.live ? (
                  <span aria-hidden className="size-1.5 animate-pulse-dot rounded-full bg-ok" />
                ) : null}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}
