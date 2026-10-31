'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { DOCS_NAV } from './nav';

export function DocsNav() {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On phones the tabs scroll sideways: bring the open guide into view.
  useEffect(() => {
    const row = nav.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
    }
  }, [pathname]);
  return (
    <nav
      ref={nav}
      aria-label="Documentation"
      // Below md: one scrolling row with a fade at the right edge that hints there is more.
      className="flex w-full max-w-full min-w-0 [scrollbar-width:none] gap-1 overflow-x-auto [mask-image:linear-gradient(to_right,black_85%,transparent)] md:flex-col md:gap-5 md:[mask-image:none] [&::-webkit-scrollbar]:hidden"
    >
      {DOCS_NAV.map((section) => (
        <div
          key={section.group}
          className="flex w-max shrink-0 gap-1 md:w-auto md:shrink md:flex-col"
        >
          <p className="hidden px-2.5 pb-1 text-xs font-semibold text-fg-2 md:block">
            {section.group}
          </p>
          {section.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? 'page' : undefined}
              className={cn(
                'shrink-0 rounded-md px-2.5 py-2 text-[15px] text-fg-2 transition-colors hover:bg-surface hover:text-fg md:py-1.5',
                pathname === item.href && 'bg-surface-2 text-fg',
              )}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
