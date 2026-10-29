import { describe, expect, it } from 'vitest';
import { PREVIEW_PAGES, pageMetadata, previewPage, type PreviewSlug } from './page-meta';

const slugs = Object.keys(PREVIEW_PAGES) as PreviewSlug[];

describe('pageMetadata', () => {
  it('covers the legal, research, roadmap, marketplace and invite pages', () => {
    expect(slugs).toEqual(
      expect.arrayContaining(['terms', 'privacy', 'research', 'roadmap', 'marketplace', 'invite']),
    );
  });

  it('gives each page its own preview title and image', () => {
    const titles = new Set<string>();
    const images = new Set<string>();
    for (const slug of slugs) {
      const meta = pageMetadata(slug);
      const og = meta.openGraph as { title: string; images: { url: string; width: number }[] };
      const twitter = meta.twitter as { card: string; images: { url: string }[] };
      expect(og.title).toBe(`${PREVIEW_PAGES[slug].title} · shipLua`);
      expect(og.images[0]).toMatchObject({ url: `/og/${slug}`, width: 1200, height: 630 });
      expect(twitter.card).toBe('summary_large_image');
      expect(twitter.images[0]?.url).toBe(`/og/${slug}`);
      titles.add(og.title);
      images.add(og.images[0]!.url);
    }
    expect(titles.size).toBe(slugs.length);
    expect(images.size).toBe(slugs.length);
  });

  it('keeps preview text within what link previews show', () => {
    for (const page of Object.values(PREVIEW_PAGES)) {
      expect(page.title.length).toBeLessThanOrEqual(60);
      expect(page.description.length).toBeLessThanOrEqual(200);
    }
  });
});

describe('previewPage', () => {
  it('finds listed slugs only', () => {
    expect(previewPage('terms')?.title).toBe('Terms of service');
    expect(previewPage('nope')).toBeUndefined();
    expect(previewPage('constructor')).toBeUndefined();
    expect(previewPage('__proto__')).toBeUndefined();
  });
});
