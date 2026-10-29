'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

/** Support reference in Geist Mono with a Copy button. */
export function ErrorReference({ requestId }: { requestId: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <p className="mt-3 flex flex-wrap items-center justify-center gap-1 text-2xs text-fg-3">
      <span className="font-mono break-all">Reference {requestId}</span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => void navigator.clipboard?.writeText(requestId).then(() => setCopied(true))}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </p>
  );
}
