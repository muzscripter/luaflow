'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

export interface TabsNavItem {
  href: string;
  label: string;
  count?: number;
  /** Match only this exact path (for an overview tab whose path prefixes the others). */
  exact?: boolean;
}

function isActive(pathname: string, item: TabsNavItem) {
  const path = item.href.split(/[?#]/)[0] ?? item.href;
  return item.exact ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * Link tabs for a page header. The current page gets aria-current and a 1px underline; the
 * row scrolls sideways on narrow screens instead of wrapping.
 */
export function TabsNav({
  items,
  label,
  className,
}: {
  items: readonly TabsNavItem[];
  /** Accessible name, e.g. "Experience sections". */
  label: string;
  className?: string;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className={cn('border-b border-line', className)}>
      <ul className="scrollbar-thin -mb-px flex gap-4 overflow-x-auto">
        {items.map((item) => {
          const active = isActive(pathname, item);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative inline-flex h-9 items-center gap-1.5 text-[13px] text-fg-3 transition-colors hover:text-fg',
                  'focus-visible:rounded-sm focus-visible:outline-offset-[-2px]',
                  active &&
                    'text-fg after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-fg',
                )}
              >
                {item.label}
                {item.count !== undefined ? (
                  <span className="rounded-sm bg-surface-3 px-1 text-2xs text-fg-3 tabular-nums">
                    {item.count.toLocaleString('en-US')}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** In-page segmented choice; lives in its own file and is re-exported here with the tabs. */
export { ToggleGroup, type ToggleOption } from './toggle-group';
