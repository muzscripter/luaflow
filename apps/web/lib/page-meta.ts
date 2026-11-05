import type { Metadata } from 'next';

/**
 * Link previews (Open Graph and X/Twitter cards) for each kind of page. Every entry gets its own
 * title and its own image at /og/{slug}; relative URLs resolve against the root layout's
 * metadataBase (siteUrl(), https://shiplua.com by default).
 */
export interface PreviewPage {
  /** Small label above the title on the image, naming the kind of page. */
  kicker: string;
  title: string;
  description: string;
  /** Canonical path, when the page has a fixed one. */
  path?: string;
}

export const PREVIEW_PAGES = {
  terms: {
    kicker: 'Legal',
    title: 'Terms of service',
    description: 'The rules for using shipLua during its invite-only beta.',
    path: '/terms',
  },
  privacy: {
    kicker: 'Legal',
    title: 'Privacy policy',
    description: 'What shipLua stores, who can see it, who processes it and how to delete it.',
    path: '/privacy',
  },
  cookies: {
    kicker: 'Legal',
    title: 'Cookie policy',
    description: 'Every cookie shipLua sets and why there is no cookie banner.',
    path: '/cookies',
  },
  refunds: {
    kicker: 'Legal',
    title: 'Refund and cancellation policy',
    description: 'How shipLua plans, trials and credits are charged, cancelled and refunded.',
    path: '/refunds',
  },
  research: {
    kicker: 'Research',
    title: 'Intelligence Lab',
    description:
      "What shipLua's AI and analytics do today, the questions we are still studying, and how we will publish results.",
    path: '/research',
  },
  roadmap: {
    kicker: 'Roadmap',
    title: 'Roadmap',
    description: 'The shipLua launch on November 25, 2026, and what comes next for Roblox studios.',
    path: '/roadmap',
  },
  changelog: {
    kicker: 'Changelog',
    title: 'Changelog',
    description: 'What changed in shipLua, release by release.',
    path: '/changelog',
  },
  contact: {
    kicker: 'Contact',
    title: 'Contact',
    description:
      'Questions, partnerships or early access for your studio. Write to the shipLua team.',
    path: '/contact',
  },
  docs: {
    kicker: 'Docs',
    title: 'Getting started',
    description:
      'Guides for connecting Roblox, installing the SDK and running live ops in shipLua.',
    path: '/docs',
  },
  experiences: {
    kicker: 'Games',
    title: 'Games',
    description: 'Popular Roblox games right now, with live player counts from Roblox.',
    path: '/experiences',
  },
  features: {
    kicker: 'Features',
    title: 'Features',
    description:
      'Roblox analytics, A/B tests, remote configs, live ops and AI agents that ask before they act.',
    path: '/features',
  },
  security: {
    kicker: 'Security',
    title: 'Security',
    description: 'How shipLua protects your account, your workspace and your game source.',
    path: '/security',
  },
  status: {
    kicker: 'Status',
    title: 'Status and known issues',
    description:
      'Problems the shipLua team has confirmed, what we are doing about them, and workarounds.',
    path: '/status',
  },
  marketplace: {
    kicker: 'Marketplace',
    title: 'Market',
    description: 'Trending and rising Roblox games, studios and opportunities, from public data.',
  },
  invite: {
    kicker: 'Invitation',
    title: 'Join a workspace',
    description: 'You have been invited to a studio workspace on shipLua.',
    path: '/invite',
  },
  join: {
    kicker: 'Invitation',
    title: 'Join a studio',
    description: 'Join your team on shipLua to plan updates and watch how your games perform.',
    path: '/join',
  },
} as const satisfies Record<string, PreviewPage>;

export type PreviewSlug = keyof typeof PREVIEW_PAGES;

export const OG_SIZE = { width: 1200, height: 630 } as const;

/** The entry for a URL segment; undefined for anything not listed (prototype keys included). */
export function previewPage(slug: string): PreviewPage | undefined {
  return Object.hasOwn(PREVIEW_PAGES, slug) ? PREVIEW_PAGES[slug as PreviewSlug] : undefined;
}

export const previewImagePath = (slug: PreviewSlug) => `/og/${slug}`;

/** Title, description and link-preview metadata for one page kind. */
export function pageMetadata(slug: PreviewSlug): Metadata {
  const page: PreviewPage = PREVIEW_PAGES[slug];
  const title = `${page.title} · shipLua`;
  const image = { url: previewImagePath(slug), ...OG_SIZE, alt: title };
  return {
    title: page.title,
    description: page.description,
    openGraph: {
      type: 'website',
      siteName: 'shipLua',
      title,
      description: page.description,
      ...(page.path ? { url: page.path } : {}),
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: page.description,
      images: [image],
    },
  };
}
