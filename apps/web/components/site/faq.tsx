import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export interface FaqItem {
  q: string;
  a: ReactNode;
}

/** Native details/summary: accessible and works without JavaScript. */
export function Faq({ items }: { items: FaqItem[] }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {items.map((item) => (
        <details key={item.q} className="group [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] text-fg">
            {item.q}
            <ChevronDown
              className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="max-w-2xl pb-5 text-sm leading-6 text-fg-2">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
