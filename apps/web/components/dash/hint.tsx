'use client';

import { Tooltip } from 'radix-ui';
import type { ReactNode } from 'react';

/**
 * A small token-styled tooltip. The trigger is the child element as-is, so keep the same text
 * available to screen readers by other means (sr-only text or a label) when the child is not
 * focusable.
 */
export function Hint({
  content,
  children,
  side = 'top',
}: {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
}) {
  return (
    <Tooltip.Provider delayDuration={250}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side={side}
            sideOffset={6}
            className="z-50 max-w-64 rounded-md bg-surface-3 px-2 py-1 text-2xs text-fg-2 shadow-pop"
          >
            {content}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
