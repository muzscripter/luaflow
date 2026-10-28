'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { DOCS_NAV } from './nav';

export function DocsNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Documentation"
      className="flex w-full min-w-0 max-w-full gap-1 overflow-x-auto md:flex-col md:gap-5"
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
