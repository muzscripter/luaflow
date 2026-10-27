import type { ReactNode } from 'react';

/*
 * Small static illustrations for feature intros. They are drawings of the feature, not data,
 * so they carry no numbers that could be mistaken for the studio's own.
 */

function Frame({ children }: { children: ReactNode }) {
  return <div className="rounded-lg bg-bg-subtle p-4 hairline shadow-panel">{children}</div>;
}

function Bar({ width, strong }: { width: string; strong?: boolean }) {
  return (
    <div className="h-2 flex-1 rounded-full bg-surface-3">
      <div
        className={strong ? 'h-2 rounded-full bg-accent' : 'h-2 rounded-full bg-fg-4'}
        style={{ width }}
      />
    </div>
  );
}

export function ExperimentPreview() {
  return (
    <Frame>
      <p className="text-xs font-medium text-fg">Does game difficulty affect playtime?</p>
      <p className="mt-0.5 text-2xs text-fg-3">Playtime per player</p>
      <div className="mt-4 space-y-3">
        {[
          ['Control', '58%', false],
          ['Easy', '64%', false],
          ['Hard', '76%', true],
        ].map(([name, width, strong]) => (
          <div key={name as string} className="flex items-center gap-3">
            <span className="w-14 text-2xs text-fg-2">{name}</span>
            <Bar width={width as string} strong={strong as boolean} />
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2 border-t border-line pt-3">
        <span className="inline-flex h-5 items-center gap-1.5 rounded-sm bg-surface-2 px-1.5 text-2xs text-ok hairline">
          <span className="size-1.5 rounded-full bg-ok" />
          Variant better
        </span>
        <span className="text-2xs text-fg-3">with a 95% interval</span>
      </div>
    </Frame>
  );
}

function Row({ lead, children, indent }: { lead: string; children: ReactNode; indent?: boolean }) {
  return (
    <div className={indent ? 'ml-5 flex items-center gap-2' : 'flex items-center gap-2'}>
      <span className="w-9 text-right text-2xs text-fg-3">{lead}</span>
      <span className="flex h-6 flex-1 items-center gap-1.5 rounded-md bg-surface px-2 text-2xs text-fg-2 hairline">
        {children}
      </span>
    </div>
  );
}

export function SegmentPreview() {
  return (
    <Frame>
      <div className="space-y-2">
        <Row lead="Where">
          <span className="text-fg">Sessions played</span> is at least 5
        </Row>
        <Row lead="And">
          <span className="text-fg">Any</span> of the following are true
        </Row>
        <Row lead="" indent>
          <span className="text-fg">Robux spent</span> is more than 0
        </Row>
        <Row lead="Or" indent>
          did <span className="text-fg">progression</span> “World2:*”
        </Row>
      </div>
      <p className="mt-4 border-t border-line pt-3 text-2xs text-fg-3">
        Size is estimated as you build
      </p>
    </Frame>
  );
}

export function ConfigPreview() {
  return (
    <Frame>
      <p className="font-mono text-xs text-fg">coin_multiplier</p>
      <p className="mt-0.5 text-2xs text-fg-3">Default 1</p>
      <ol className="mt-4 space-y-2">
        {[
          ['1', 'Weekend event', '2'],
          ['2', 'New players, 50%', '1.5'],
        ].map(([n, rule, value]) => (
          <li
            key={n}
            className="flex items-center gap-2 rounded-md bg-surface px-2 py-1.5 text-2xs hairline"
          >
            <span className="font-mono text-fg-3">{n}</span>
            <span className="flex-1 text-fg-2">{rule}</span>
            <span className="font-mono text-fg">{value}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 border-t border-line pt-3 text-2xs text-fg-3">First matching rule wins</p>
    </Frame>
  );
}
