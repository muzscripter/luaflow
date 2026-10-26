import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export interface FaqItem {
  q: string;
  a: ReactNode;
}

/** Native details/summary: accessible and works without JavaScript. */
export function Faq({ items }: { items: FaqItem[] }) {
  return (
    <div className="divide-y divide-line rounded-lg hairline">
      {items.map((item) => (
        <details key={item.q} className="group px-5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium text-fg">
            {item.q}
            <ChevronDown
              className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="pb-5 text-sm leading-6 text-fg-2">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
