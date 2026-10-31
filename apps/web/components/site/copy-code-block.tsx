'use client';

import { useEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/ui/copy-field';

/**
 * A docs code sample with a Copy button. Long lines scroll sideways, with a fade on the right
 * edge while more is hidden past it.
 */
export function CopyCodeBlock({ code, label }: { code: string; label: string }) {
  const row = useRef<HTMLPreElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = row.current;
    if (!el) return undefined;
    const update = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, []);
  return (
    <figure className="my-5">
      <figcaption className="mb-1.5 text-2xs font-medium text-fg-3">{label}</figcaption>
      <div className="relative">
        <pre
          ref={row}
          tabIndex={0}
          aria-label={label}
          className={`scrollbar-thin overflow-x-auto rounded-lg bg-surface p-4 pr-14 font-mono text-[13px] leading-6 text-fg hairline${
            more ? ' [mask-image:linear-gradient(to_right,#000_calc(100%-4rem),transparent)]' : ''
          }`}
        >
          <code>{code}</code>
        </pre>
        <CopyButton value={code} label={label} className="absolute top-2 right-2" />
      </div>
    </figure>
  );
}
