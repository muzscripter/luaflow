import type { ShowcaseGameDto } from '@luaflow/contracts';
import { FolderClosed } from 'lucide-react';
import type { ReactNode } from 'react';
import { CodeBlock } from '@/components/ui/code-block';
import { SeverityBadge, severityBar } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import type { SampleReport } from '@/lib/sample-report';

/*
 * The hero's right side: a tilted collage behind a floating Guardian window. The collage only
 * uses artwork from games listed with permission; every other tile is abstract product UI, never
 * an invented game. The window shows real Guardian output on the bundled sample place.
 */

function Tile({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'aspect-video overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_rgb(255_255_255/0.06)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

function ArtTile({ src }: { src: string }) {
  return (
    <Tile>
      {/* Roblox serves artwork from its CDN; next/image would proxy it for no gain. */}
      <img src={src} alt="" className="size-full object-cover" />
    </Tile>
  );
}

const BARS = [38, 52, 44, 61, 57, 72, 66, 80, 74, 88];

/** Abstract product tiles: a players chart, a board and a release timeline. */
function ChartTile() {
  return (
    <Tile className="flex items-end gap-1 p-3">
      {BARS.map((h, i) => (
        <span key={i} className="flex-1 rounded-sm bg-fg-4/60" style={{ height: `${h}%` }} />
      ))}
    </Tile>
  );
}

function BoardTile() {
  return (
    <Tile className="grid grid-cols-3 gap-1.5 p-2.5">
      {[3, 2, 4].map((count, col) => (
        <div key={col} className="space-y-1.5">
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className="block h-3 rounded-sm bg-surface-3" />
          ))}
        </div>
      ))}
    </Tile>
  );
}

function TimelineTile() {
  return (
    <Tile className="flex flex-col justify-center gap-2 p-3">
      {[
        ['ml-0 w-2/3', 'bg-fg-3'],
        ['ml-[20%] w-1/2', 'bg-fg-4'],
        ['ml-[45%] w-1/3', 'bg-warn/70'],
        ['ml-[10%] w-3/4', 'bg-fg-4'],
      ].map(([size, tone], i) => (
        <span key={i} className={cn('block h-2 rounded-full', size, tone)} />
      ))}
    </Tile>
  );
}

export function HeroVisual({
  game,
  report,
}: {
  game: ShowcaseGameDto | null;
  report: SampleReport;
}) {
  const art = [game?.thumbnailUrl, game?.iconUrl].filter((src): src is string => Boolean(src));
  const tiles: ReactNode[] = [
    art[0] ? <ArtTile key="a0" src={art[0]} /> : <ChartTile key="c0" />,
    <BoardTile key="b0" />,
    <TimelineTile key="t0" />,
    <ChartTile key="c1" />,
    art[1] ? <ArtTile key="a1" src={art[1]} /> : <BoardTile key="b1" />,
    <TimelineTile key="t1" />,
    <BoardTile key="b2" />,
    <TimelineTile key="t2" />,
    <ChartTile key="c3" />,
  ];

  const finding =
    report.findings.find((f) => f.ruleId === 'monetization.process-receipt.missing') ??
    report.findings[0];
  const groups = [...new Set(report.scripts.map((s) => s.path.split('.')[0] ?? ''))].map((root) => {
    const scripts = report.scripts.filter((s) => s.path.startsWith(`${root}.`));
    const count = scripts.reduce((sum, s) => sum + s.findings, 0);
    const worst = scripts.find((s) => s.worst)?.worst ?? null;
    return { root, count, worst };
  });

  return (
    <div className="relative mx-auto w-full max-w-[640px] pt-40 sm:pt-56 lg:max-w-none lg:pt-0 lg:h-[540px]">
      {/* Collage */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-4 -right-6 left-6 h-[380px] sm:-right-16 sm:left-16 lg:-top-8 lg:-right-40 lg:left-24 lg:h-[460px] [mask-image:radial-gradient(75%_75%_at_50%_45%,#000_55%,transparent_92%)]"
      >
        <div className="site-collage grid grid-cols-3 gap-4 opacity-90">{tiles}</div>
      </div>

      {/* Floating Guardian window */}
      {finding ? (
        <figure
          aria-label="Guardian finding on a sample place"
          className="relative overflow-hidden rounded-xl bg-surface shadow-pop lg:absolute lg:bottom-0 lg:left-0 lg:w-[88%]"
        >
          <figcaption className="flex h-10 items-center gap-3 border-b border-line px-3">
            <span className="truncate text-xs text-fg">{report.fileName}</span>
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-surface-3 px-2 py-0.5 text-2xs text-fg-2">
              <span aria-hidden className="size-1.5 animate-pulse-dot rounded-full bg-ok" />
              Live analysis
            </span>
          </figcaption>
          <div className="grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)]">
            <ul className="hidden border-r border-line py-2 sm:block">
              {groups.map((group) => (
                <li
                  key={group.root}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-fg-2"
                >
                  <FolderClosed className="size-3.5 shrink-0 text-fg-3" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{group.root}</span>
                  {group.count > 0 && group.worst ? (
                    <span className="flex items-center gap-1 font-mono text-2xs text-fg-3">
                      <span
                        aria-hidden
                        className={cn('size-1.5 rounded-full', severityBar(group.worst))}
                      />
                      {group.count}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="min-w-0 space-y-3 p-4">
              <SeverityBadge severity={finding.severity} />
              <p className="text-[15px] leading-snug font-medium text-fg">{finding.title}</p>
              {finding.snippet ? (
                <CodeBlock
                  lines={finding.snippet.lines}
                  startLine={finding.snippet.startLine}
                  highlight={finding.line}
                  label={finding.scriptPath ?? undefined}
                />
              ) : null}
            </div>
          </div>
        </figure>
      ) : null}
    </div>
  );
}
