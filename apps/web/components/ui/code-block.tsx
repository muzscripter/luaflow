import { cn } from '@/lib/cn';

/**
 * Line-numbered source excerpt. Content is untrusted project source and is rendered as text.
 */
export function CodeBlock({
  lines,
  startLine = 1,
  highlight,
  className,
  label,
}: {
  lines: string[];
  startLine?: number;
  highlight?: number | null;
  className?: string;
  label?: string;
}) {
  const width = String(startLine + lines.length - 1).length;
  return (
    <figure className={cn('overflow-hidden rounded-md bg-bg-subtle hairline', className)}>
      {label ? (
        <figcaption className="truncate border-b border-line px-3 py-1.5 font-mono text-2xs text-fg-3">
          {label}
        </figcaption>
      ) : null}
      <pre className="scrollbar-thin overflow-x-auto py-2 text-xs leading-5">
        <code>
          {lines.map((line, index) => {
            const number = startLine + index;
            const active = highlight === number;
            return (
              <span
                key={number}
                className={cn(
                  'flex pr-4',
                  active && 'bg-signal/[0.07] shadow-[inset_2px_0_0_var(--color-signal)]',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'select-none px-3 text-right tabular-nums',
                    active ? 'text-signal' : 'text-fg-3/60',
                  )}
                  style={{ minWidth: `${width + 2}ch` }}
                >
                  {number}
                </span>
                <span className={cn('whitespace-pre', active ? 'text-fg' : 'text-fg-2')}>
                  {line || ' '}
                </span>
              </span>
            );
          })}
        </code>
      </pre>
    </figure>
  );
}
