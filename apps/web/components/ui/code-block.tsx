import { cn } from '@/lib/cn';
import { tokenizeLuau, type TokenKind } from '@/lib/luau-highlight';

/** Quiet syntax colours: structure in brightness, strings and numbers in two muted hues. */
const TOKEN: Record<TokenKind, string> = {
  keyword: 'text-(--code-keyword)',
  builtin: 'text-fg',
  string: 'text-(--code-string)',
  number: 'text-(--code-number)',
  comment: 'text-fg-3 italic',
  text: '',
};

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
    <figure className={cn('overflow-hidden rounded-md bg-bg hairline', className)}>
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
                  'flex w-max min-w-full pr-4',
                  active && 'bg-fg/[0.04] shadow-[inset_2px_0_0_var(--color-fg-3)]',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'shrink-0 select-none px-3 text-right tabular-nums',
                    active ? 'text-fg-2' : 'text-fg-4',
                  )}
                  style={{ minWidth: `${width + 2}ch` }}
                >
                  {number}
                </span>
                <span className={cn('whitespace-pre', active ? 'text-fg' : 'text-fg-2')}>
                  {line
                    ? tokenizeLuau(line).map((token, i) => (
                        <span key={i} className={TOKEN[token.kind]}>
                          {token.text}
                        </span>
                      ))
                    : ' '}
                </span>
              </span>
            );
          })}
        </code>
      </pre>
    </figure>
  );
}
