import type { HelpItem } from '@luaflow/contracts';
import { Fragment } from 'react';
import { cn } from '@/lib/cn';

/** `like this` in help text becomes code. */
function Steps({ text }: { text: string }) {
  return (
    <>
      {text.split('`').map((part, index) =>
        index % 2 === 1 ? (
          <code key={index} className="font-mono text-[0.92em] break-all">
            {part}
          </code>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/**
 * Requirements or troubleshooting from `@luaflow/contracts`, as a list of titles with steps. Used
 * in the docs, the Connect your AI step and the AI tools page, so all three say the same thing.
 */
export function HelpList({
  items,
  className,
  compact = false,
}: {
  items: readonly HelpItem[];
  className?: string;
  compact?: boolean;
}) {
  return (
    <ul className={cn('space-y-3', className)}>
      {items.map((item) => (
        <li key={item.title}>
          <p className={cn('font-medium text-fg', compact ? 'text-xs' : 'text-sm')}>{item.title}</p>
          <ul
            className={cn(
              'mt-1 list-disc space-y-0.5 pl-5 text-fg-2',
              compact ? 'text-xs leading-5' : 'text-sm leading-6',
            )}
          >
            {item.steps.map((step) => (
              <li key={step}>
                <Steps text={step} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
