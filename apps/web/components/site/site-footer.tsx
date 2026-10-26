import Link from 'next/link';
import { Wordmark } from '@/components/brand';
import { DotWordmark } from '@/components/site/dot-wordmark';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/#ai-operations', label: 'AI operations' },
      { href: '/#studio', label: 'Studio management' },
      { href: '/#liveops', label: 'LiveOps' },
      { href: '/#guardian', label: 'Guardian audits' },
      { href: '/#status', label: 'What’s available' },
      { href: '/pricing', label: 'Pricing' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { href: '/docs', label: 'Documentation' },
      { href: '/docs/exporting-your-place', label: 'Exporting a place' },
      { href: '/docs/rules', label: 'Rule reference' },
    ],
  },
  {
    title: 'Trust',
    links: [
      { href: '/security', label: 'Security model' },
      { href: '/docs/data-handling', label: 'Data handling' },
      { href: '/contact', label: 'Contact' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="space-y-3">
          <Wordmark />
          <p className="max-w-xs text-xs leading-5 text-fg-3">
            The Roblox studio operations platform. Not affiliated with or endorsed by Roblox
            Corporation.
          </p>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-xs font-medium text-fg">{column.title}</p>
            <ul className="mt-3 space-y-2">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-xs text-fg-3 transition-colors hover:text-fg"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-[1200px] overflow-hidden px-4 pt-4 sm:px-6">
        <DotWordmark className="w-full translate-y-[18%]" />
      </div>
      <div className="relative border-t border-line bg-bg">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-2xs text-fg-3 sm:px-6">
          <span>© {new Date().getFullYear()} LuaFlow</span>
          <span>Early access</span>
        </div>
      </div>
    </footer>
  );
}
