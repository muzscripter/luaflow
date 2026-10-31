'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';

/** The API's reference for a failed request, with a button to copy it for support. */
export function RequestId({ id, className }: { id: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the id stays selectable text.
    }
  }
  return (
    <span
      className={cn('inline-flex flex-wrap items-center gap-1.5 text-2xs text-fg-3', className)}
    >
      <span>Request ID</span>
      <code className="font-mono select-all">{id}</code>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? 'Request ID copied' : 'Copy request ID'}
        className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-fg-2 hover:bg-surface-2 hover:text-fg"
      >
        {copied ? (
          <Check className="size-3" aria-hidden />
        ) : (
          <Copy className="size-3" aria-hidden />
        )}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}
