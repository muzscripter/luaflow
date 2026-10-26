'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

export const DOCS_NAV = [
  { href: '/docs', label: 'Getting started' },
  { href: '/docs/exporting-your-place', label: 'Exporting your place' },
  { href: '/docs/rules', label: 'Rule reference' },
  { href: '/docs/data-handling', label: 'Data handling' },
];

export function DocsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Documentation" className="flex gap-1 overflow-x-auto md:flex-col">
      {DOCS_NAV.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={pathname === item.href ? 'page' : undefined}
          className={cn(
            'shrink-0 rounded-md px-2.5 py-1.5 text-sm text-fg-3 transition-colors hover:text-fg',
            pathname === item.href && 'bg-surface-2 text-fg',
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
