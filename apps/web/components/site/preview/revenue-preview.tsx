import { Coins, TrendingUp, Users } from 'lucide-react';
import { CountUp } from '@/components/site/fx/count-up';
import { cn } from '@/lib/cn';
import { Delta, Kpi } from './delta';

/*
 * "Robux": the Monetization page as the app lays it out. Revenue numbers on top, then Robux per
 * day as bars with payer conversion as a line, and the update that moved them. When the card
 * scrolls in, the numbers count up, the bars rise and the line draws. Illustrative numbers.
 */

/** Robux earned per day over two weeks, in millions; Update 41 ships on day 9. */
const REVENUE = [2.9, 3.0, 2.8, 3.1, 3.3, 3.6, 3.4, 3.2, 3.3, 3.7, 3.9, 4.1, 4.4, 4.6];
/** Share of daily players who paid, in percent. */
const PAYERS = [2.0, 2.0, 1.9, 2.1, 2.1, 2.2, 2.1, 2.1, 2.2, 2.4, 2.4, 2.5, 2.6, 2.6];
const UPDATE_DAY = 9;

const TILES = [
  {
    label: 'Daily revenue, total',
    value: 47_300_000,
    format: 'compact',
    prefix: 'R$ ',
    delta: '22%',
    icon: Coins,
  },
  {
    label: 'Payer conversion',
    value: 2.6,
    format: 'percent',
    prefix: '',
    delta: '0.4',
    icon: Users,
  },
  {
    label: 'Revenue per daily player',
    value: 0.79,
    format: 'decimal',
    prefix: 'R$ ',
    delta: '11%',
    icon: TrendingUp,
  },
] as const;

function Chart() {
  const w = 560;
  const h = 150;
  const max = 5;
  const step = w / REVENUE.length;
  const bar = step * 0.62;
  const line = PAYERS.map(
    (v, i) => `${(i * step + step / 2).toFixed(1)},${(h - ((v - 1.4) / 1.6) * h).toFixed(1)}`,
  ).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full" preserveAspectRatio="none" aria-hidden>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} className="stroke-white/[0.05]" />
      ))}
      {REVENUE.map((v, i) => {
        const height = (v / max) * h;
        return (
          <rect
            key={i}
            x={i * step + (step - bar) / 2}
            y={h - height}
            width={bar}
            height={height}
            rx="2"
            className={cn(
              'site-col-grow',
              i >= UPDATE_DAY ? 'fill-[#2f5bff]' : 'fill-[#2f5bff]/45',
            )}
            style={{ animationDelay: `${200 + i * 45}ms` }}
          />
        );
      })}
      <line
        x1={UPDATE_DAY * step}
        x2={UPDATE_DAY * step}
        y1="0"
        y2={h}
        className="stroke-fg-3"
        strokeDasharray="2 3"
        vectorEffect="non-scaling-stroke"
      />
      <polyline
        points={line}
        fill="none"
        stroke="#93a4f4"
        strokeWidth="1.75"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="site-chart-line"
      />
    </svg>
  );
}

export function RevenuePreview() {
  return (
    <figure
      aria-label="Example Monetization page: Robux per day and payer conversion"
      className="overflow-hidden rounded-xl bg-surface text-left hairline"
    >
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <span className="text-[13px] font-medium text-fg">Monetization</span>
        <span className="hidden text-2xs text-fg-2 sm:inline">
          Robux earned and the share of players who pay
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 border-b border-line sm:grid-cols-3 sm:gap-0">
        {TILES.map((tile, index) => (
          <div
            key={tile.label}
            className="border-line px-4 py-3 [&:not(:first-child)]:border-t sm:[&:not(:first-child)]:border-t-0 sm:[&:not(:first-child)]:border-l"
          >
            <Kpi
              icon={tile.icon}
              label={tile.label}
              delta={<Delta value={tile.delta} direction="up" />}
            >
              <span className="text-xl font-semibold tracking-[-0.02em] text-fg tabular-nums">
                {tile.prefix}
                <CountUp
                  value={tile.value}
                  format={tile.format}
                  decimals={tile.format === 'decimal' ? 2 : 1}
                  delay={150 + index * 120}
                  duration={1800}
                />
              </span>
            </Kpi>
          </div>
        ))}
      </div>
      <div className="px-4 pt-3 pb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-fg-2">
          <span className="text-[12.5px] text-fg-2">Revenue and payer conversion</span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm bg-[#2f5bff]" />
            Robux per day
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-3 rounded-full bg-[#93a4f4]" />
            Payer conversion
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <span aria-hidden className="h-px w-3 border-t border-dashed border-fg-3" />
            Update 41 · Trading board
          </span>
        </div>
        <div className="mt-2">
          <Chart />
        </div>
      </div>
    </figure>
  );
}
