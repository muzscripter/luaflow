'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

/** Copies text and shows "Copied" for a moment; announces the result to screen readers. */
export function CopyButton({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      className={className}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setCopied(true));
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span role="status" className="sr-only">
        {copied ? 'Copied' : ''}
      </span>
    </Button>
  );
}

/** Read-only text (a command, a config block, a link) with a copy button in its corner. */
export function CopyBlock({
  value,
  label,
  className,
  scroll = false,
}: {
  value: string;
  label: string;
  className?: string;
  /** Keep lines unbroken and scroll sideways (with a fade on the right) instead of wrapping. */
  scroll?: boolean;
}) {
  return (
    <div className={cn('relative', className)}>
      <pre
        className={cn(
          'max-h-64 overflow-auto rounded-md bg-bg-subtle p-3 pr-12 font-mono text-xs leading-5 text-fg hairline',
          scroll ? 'overflow-x-auto whitespace-pre' : 'break-all whitespace-pre-wrap',
        )}
      >
        {value}
      </pre>
      {scroll ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-px right-px w-12 rounded-r-md bg-gradient-to-l from-bg-subtle to-transparent"
        />
      ) : null}
      <CopyButton value={value} label={label} className="absolute top-1.5 right-1.5" />
    </div>
  );
}
