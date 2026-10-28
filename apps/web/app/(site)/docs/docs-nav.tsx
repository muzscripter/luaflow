'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

/** The resource center, grouped the way a studio sets shipLua up. */
export const DOCS_NAV = [
  {
    group: 'Start here',
    items: [
      { href: '/docs/what-shiplua-does', label: 'What shipLua does' },
      { href: '/docs', label: 'Getting started' },
      { href: '/docs/connect-roblox', label: 'Connect Roblox' },
      { href: '/docs/integrations', label: 'Integrations' },
    ],
  },
  {
    group: 'Analytics SDK',
    items: [
      { href: '/docs/install-sdk', label: 'Install the SDK' },
      { href: '/docs/track-events', label: 'Track events' },
      { href: '/docs/funnels', label: 'Funnels' },
      { href: '/docs/saved-funnels', label: 'Saved funnels' },
      { href: '/docs/player-feedback', label: 'Player feedback' },
    ],
  },
  {
    group: 'Optimize',
    items: [
      { href: '/docs/ab-testing', label: 'A/B testing' },
      { href: '/docs/remote-configs', label: 'Remote configs' },
      { href: '/docs/update-planner', label: 'Update planner' },
      { href: '/docs/liveops', label: 'LiveOps' },
    ],
  },
  {
    group: 'Run the studio',
    items: [{ href: '/docs/agents', label: 'Agents' }],
  },
  {
    group: 'Tools',
    items: [{ href: '/docs/ai-tools', label: 'AI, MCP and editors' }],
  },
  {
    group: 'Guardian',
    items: [
      { href: '/docs/first-audit', label: 'Your first audit' },
      { href: '/docs/exporting-your-place', label: 'Exporting your place' },
      { href: '/docs/rules', label: 'Rule reference' },
    ],
  },
  {
    group: 'Trust',
    items: [{ href: '/docs/data-handling', label: 'Data handling' }],
  },
];

export function DocsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Documentation" className="flex gap-1 overflow-x-auto md:flex-col md:gap-4">
      {DOCS_NAV.map((section) => (
        <div key={section.group} className="flex gap-1 md:flex-col">
          <p className="hidden px-2.5 text-2xs font-medium text-fg-4 md:block">{section.group}</p>
          {section.items.map((item) => (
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
        </div>
      ))}
    </nav>
  );
}
