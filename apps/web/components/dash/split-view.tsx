'use client';

import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { Group, Panel, Separator, useDefaultLayout, usePanelRef } from 'react-resizable-panels';
import { cn } from '@/lib/cn';
import { safeStorage } from './storage';
import { LG_QUERY, useMediaQuery } from './use-media-query';

/** A 1px divider with a wider invisible grab area; focusable, arrow keys resize. */
function Handle({ label }: { label: string }) {
  return (
    <Separator
      aria-label={label}
      className={cn(
        'group relative w-px shrink-0 bg-line outline-none transition-colors',
        'before:absolute before:inset-y-0 before:-left-1.5 before:w-3 before:content-[""]',
        'hover:bg-line-strong focus-visible:bg-accent data-[separator=active]:bg-accent',
      )}
    />
  );
}

/**
 * A list | detail layout with a draggable divider. Sizes persist per `id` in localStorage.
 * Below the lg breakpoint the panes stack (list first) and nothing is resizable.
 */
export function SplitView({
  id,
  list,
  detail,
  defaultListSize = 36,
  minListSize = 22,
  maxListSize = 60,
  listLabel = 'List',
  detailLabel = 'Details',
  className,
}: {
  id: string;
  list: ReactNode;
  detail: ReactNode;
  /** Percent of the width. */
  defaultListSize?: number;
  minListSize?: number;
  maxListSize?: number;
  listLabel?: string;
  detailLabel?: string;
  className?: string;
}) {
  const wide = useMediaQuery(LG_QUERY);
  const layout = useDefaultLayout({ id: `lf:split:${id}`, storage: safeStorage });
  if (!wide) {
    return (
      <div className={cn('flex flex-col gap-3', className)}>
        <section aria-label={listLabel} className="min-w-0">
          {list}
        </section>
        <section aria-label={detailLabel} className="min-w-0">
          {detail}
        </section>
      </div>
    );
  }
  return (
    <Group
      id={`lf-split-${id}`}
      orientation="horizontal"
      defaultLayout={layout.defaultLayout}
      onLayoutChanged={layout.onLayoutChanged}
      className={cn('min-h-0', className)}
    >
      <Panel
        id="list"
        defaultSize={`${defaultListSize}%`}
        minSize={`${minListSize}%`}
        maxSize={`${maxListSize}%`}
        aria-label={listLabel}
        className="h-full min-w-0 overflow-auto"
      >
        {list}
      </Panel>
      <Handle label={`Resize ${listLabel.toLowerCase()}`} />
      <Panel id="detail" aria-label={detailLabel} className="h-full min-w-0 overflow-auto">
        {detail}
      </Panel>
    </Group>
  );
}

/**
 * Main content with a collapsible side panel on the right (inspector, assistant). Open state
 * can be controlled; sizes persist per `id`. Below lg the side panel stacks under the main.
 */
export function ResizableSidePanel({
  id,
  main,
  side,
  open = true,
  onOpenChange,
  defaultSideSize = 30,
  minSideSize = 20,
  maxSideSize = 50,
  sideLabel = 'Side panel',
  showToggle = true,
  className,
}: {
  id: string;
  main: ReactNode;
  side: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultSideSize?: number;
  minSideSize?: number;
  maxSideSize?: number;
  sideLabel?: string;
  /** Show a small open/close button at the top of the divider. */
  showToggle?: boolean;
  className?: string;
}) {
  const wide = useMediaQuery(LG_QUERY);
  const panel = usePanelRef();
  const layout = useDefaultLayout({ id: `lf:side:${id}`, storage: safeStorage });

  useEffect(() => {
    const handle = panel.current;
    if (!handle) {
      return;
    }
    if (open && handle.isCollapsed()) {
      handle.expand();
    } else if (!open && !handle.isCollapsed()) {
      handle.collapse();
    }
  }, [open, panel, wide]);

  if (!wide) {
    return (
      <div className={cn('flex flex-col gap-3', className)}>
        <div className="min-w-0">{main}</div>
        {open ? (
          <aside aria-label={sideLabel} className="min-w-0">
            {side}
          </aside>
        ) : null}
      </div>
    );
  }

  const toggle = showToggle ? (
    <button
      type="button"
      onClick={() => onOpenChange?.(!open)}
      aria-label={open ? `Hide ${sideLabel.toLowerCase()}` : `Show ${sideLabel.toLowerCase()}`}
      aria-expanded={open}
      className="absolute top-2 right-2 z-10 inline-flex size-6 items-center justify-center rounded-sm text-fg-3 hover:bg-surface-2 hover:text-fg"
    >
      {open ? (
        <PanelRightClose aria-hidden className="size-3.5" />
      ) : (
        <PanelRightOpen aria-hidden className="size-3.5" />
      )}
    </button>
  ) : null;

  return (
    <Group
      id={`lf-side-${id}`}
      orientation="horizontal"
      defaultLayout={layout.defaultLayout}
      onLayoutChanged={layout.onLayoutChanged}
      className={cn('relative min-h-0', className)}
    >
      <Panel id="main" className="relative h-full min-w-0 overflow-auto">
        {onOpenChange ? toggle : null}
        {main}
      </Panel>
      <Handle label={`Resize ${sideLabel.toLowerCase()}`} />
      <Panel
        id="side"
        panelRef={panel}
        collapsible
        collapsedSize={0}
        defaultSize={`${defaultSideSize}%`}
        minSize={`${minSideSize}%`}
        maxSize={`${maxSideSize}%`}
        onResize={(size) => {
          const collapsed = size.asPercentage === 0;
          if (collapsed === open) {
            onOpenChange?.(!collapsed);
          }
        }}
        className="h-full min-w-0 overflow-auto"
      >
        <aside aria-label={sideLabel} className="h-full">
          {side}
        </aside>
      </Panel>
    </Group>
  );
}
