import type { MetadataRoute } from 'next';
import { DOCS_NAV } from '@/app/(site)/docs/nav';
import { BENCHMARK_HREF, BENCHMARK_PUBLIC } from '@/lib/robloxbench/visibility';
import { siteUrl } from '@/lib/site-url';

const PAGES = [
  '',
  '/features',
  '/pricing',
  '/experiences',
  '/security',
  '/changelog',
  '/contact',
  '/privacy',
  '/terms',
  '/status',
  ...(BENCHMARK_PUBLIC ? [BENCHMARK_HREF] : []),
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const docs = DOCS_NAV.flatMap((section) => section.items.map((item) => item.href));
  const paths = [...new Set([...PAGES, ...docs])];
  return paths.map((path) => ({
    url: `${base}${path || '/'}`,
    changeFrequency: path === '' || path === '/changelog' ? 'weekly' : 'monthly',
    priority: path === '' ? 1 : path === '/pricing' || path === '/features' ? 0.8 : 0.6,
  }));
}
