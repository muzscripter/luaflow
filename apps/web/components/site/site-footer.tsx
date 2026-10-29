import Link from 'next/link';
import { Wordmark } from '@/components/brand';
import { BENCHMARK_HREF, BENCHMARK_LABEL, BENCHMARK_PUBLIC } from '@/lib/robloxbench/visibility';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/features', label: 'Features' },
      { href: '/#brain', label: 'Brain demo' },
      { href: '/research', label: 'Intelligence Lab' },
      { href: '/#market', label: 'Market' },
      ...(BENCHMARK_PUBLIC ? [{ href: '/#benchmark', label: BENCHMARK_LABEL }] : []),
      { href: '/roadmap', label: 'Roadmap' },
      { href: '/docs/ai-tools', label: 'Coding agents' },
      { href: '/experiences', label: 'Experiences' },
      { href: '/pricing', label: 'Pricing' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { href: '/docs', label: 'Documentation' },
      { href: '/docs/exporting-your-place', label: 'Exporting a place' },
      { href: '/docs/rules', label: 'Rule reference' },
      ...(BENCHMARK_PUBLIC ? [{ href: BENCHMARK_HREF, label: BENCHMARK_LABEL }] : []),
    ],
  },
  {
    title: 'Trust',
    links: [
      { href: '/security', label: 'Security model' },
      { href: '/docs/data-handling', label: 'Data handling' },
      { href: '/privacy', label: 'Privacy policy' },
      { href: '/terms', label: 'Terms of service' },
      { href: '/status', label: 'Status' },
      { href: '/changelog', label: 'Changelog' },
      { href: '/contact', label: 'Contact' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer>
      <div className="site-rule mx-auto max-w-[1200px]" />
      <div className="mx-auto grid max-w-[1200px] gap-12 px-4 py-16 sm:px-6 md:grid-cols-[1.6fr_repeat(3,1fr)] md:py-20">
        <div className="space-y-4">
          <Wordmark />
          <p className="max-w-xs text-sm leading-6 text-fg-3">
            Analytics, live ops and AI agents for Roblox games. Not affiliated with or endorsed by
            Roblox Corporation.
          </p>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-sm text-fg-3">{column.title}</p>
            <ul className="mt-4 space-y-3">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm font-medium text-fg-2 transition-colors hover:text-fg"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="site-rule mx-auto max-w-[1200px]" />
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-fg-3 sm:px-6">
        <span>© {new Date().getFullYear()} shipLua</span>
        <span className="text-fg-4">Early access</span>
        <p className="w-full text-fg-4">
          Game icons and player counts are public Roblox data. Games shown are examples, not shipLua
          customers.
        </p>
      </div>
    </footer>
  );
}
