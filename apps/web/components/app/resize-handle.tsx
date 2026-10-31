'use client';

import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/cn';

/**
 * A 1px edge you can drag, or focus and move with the arrow keys, to set a panel's width.
 * `side` is the edge of the panel the handle sits on; dragging away from the panel widens it.
 */
export function ResizeHandle({
  label,
  side,
  width,
  min,
  max,
  onResize,
  onReset,
  className,
}: {
  label: string;
  side: 'left' | 'right';
  width: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  /** Double-click puts the default width back. */
  onReset?: () => void;
  className?: string;
}) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const sign = side === 'right' ? 1 : -1;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    onResize(start.current.width + sign * (event.clientX - start.current.x));
  };
  const onPointerUp = () => {
    start.current = null;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 40 : 10;
    if (event.key === 'ArrowLeft') onResize(width - sign * step);
    else if (event.key === 'ArrowRight') onResize(width + sign * step);
    else if (event.key === 'Home') onResize(min);
    else if (event.key === 'End') onResize(max);
    else return;
    event.preventDefault();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={cn(
        'group absolute inset-y-0 z-10 w-2 cursor-col-resize outline-none',
        side === 'right' ? '-right-1' : '-left-1',
        className,
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent transition-[width,background-color,border-radius] group-hover:bg-line-strong group-focus-visible:w-[3px] group-focus-visible:rounded-full group-focus-visible:bg-accent group-active:bg-accent"
      />
    </div>
  );
}
