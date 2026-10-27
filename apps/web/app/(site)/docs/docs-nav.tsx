'use client';

import { PLAYBOOK_TOPICS } from '@luaflow/playbook';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

/** The resource center, grouped the way a studio sets ShipLua up. */
export const DOCS_NAV = [
  {
    group: 'Start here',
    items: [
      { href: '/docs', label: 'Getting started' },
      { href: '/docs/connect-roblox', label: 'Connect Roblox' },
    ],
  },
  {
    group: 'Analytics SDK',
    items: [
      { href: '/docs/install-sdk', label: 'Install the SDK' },
      { href: '/docs/track-events', label: 'Track events' },
      { href: '/docs/player-feedback', label: 'Player feedback' },
    ],
  },
  {
    group: 'Optimize',
    items: [
      { href: '/docs/ab-testing', label: 'A/B testing' },
      { href: '/docs/remote-configs', label: 'Remote configs' },
    ],
  },
  {
    group: 'Game design playbook',
    items: [
      { href: '/docs/playbook', label: 'Overview' },
      ...PLAYBOOK_TOPICS.map((topic) => ({
        href: `/docs/playbook/${topic.id}`,
        label: topic.title,
      })),
    ],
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
