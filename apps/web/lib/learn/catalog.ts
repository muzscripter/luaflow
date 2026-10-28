/**
 * shipLua Learn: a short course that builds on /docs. Each lesson is an MDX file under
 * `content/learn/`. Metric popovers deep-link here so a number on a dashboard can explain itself.
 */

export interface LearnLessonMeta {
  slug: string;
  title: string;
  summary: string;
  /** Section in the book TOC. */
  chapter: string;
  order: number;
  /** Related help-center paths under /docs. */
  docs: string[];
  /** Search keywords beyond the title and summary. */
  keywords: string[];
}

export const LEARN_LESSONS: LearnLessonMeta[] = [
  {
    slug: 'analytics-basics',
    title: 'Analytics basics',
    summary: 'What to measure first, Roblox analytics vs the shipLua SDK, and how to read a chart.',
    chapter: 'Foundations',
    order: 1,
    docs: ['/docs', '/docs/track-events', '/docs/connect-roblox'],
    keywords: ['dau', 'ccu', 'metric', 'chart', 'overview', 'basics'],
  },
  {
    slug: 'retention',
    title: 'Retention',
    summary: 'D1, D7 and D30: what they mean, why day 30 lags, and how to improve them.',
    chapter: 'Foundations',
    order: 2,
    docs: ['/docs/track-events'],
    keywords: ['d1', 'd7', 'd30', 'return', 'cohort', 'session'],
  },
  {
    slug: 'funnels',
    title: 'Funnels',
    summary: 'Ordered steps, drop-off, saved funnels, and when empty really means “SDK not live”.',
    chapter: 'Foundations',
    order: 3,
    docs: ['/docs/funnels', '/docs/saved-funnels', '/docs/install-sdk'],
    keywords: ['conversion', 'drop-off', 'tutorial', 'onboarding'],
  },
  {
    slug: 'ab-testing',
    title: 'A/B testing',
    summary: 'When to run an experiment, how shipLua assigns variants, and how to read a result.',
    chapter: 'Experiments',
    order: 4,
    docs: ['/docs/ab-testing', '/docs/remote-configs'],
    keywords: ['experiment', 'variant', 'significance', 'remote config'],
  },
  {
    slug: 'monetization',
    title: 'Monetization',
    summary: 'Robux, payer share, ARPPU, and how game passes and developer products show up.',
    chapter: 'Live games',
    order: 5,
    docs: ['/docs/track-events'],
    keywords: ['robux', 'revenue', 'payer', 'arppu', 'game pass', 'purchase'],
  },
  {
    slug: 'live-ops',
    title: 'Live ops',
    summary: 'Events, calendars, and reading the room while an update is live.',
    chapter: 'Live games',
    order: 6,
    docs: ['/docs/liveops', '/docs/update-planner'],
    keywords: ['event', 'calendar', 'season', 'campaign'],
  },
  {
    slug: 'genre-release-prep',
    title: 'Genre release prep',
    summary:
      'What to set up before a genre-typical launch: tracking, funnels, and a first experiment.',
    chapter: 'Shipping',
    order: 7,
    docs: ['/docs/install-sdk', '/docs/funnels', '/docs/ab-testing', '/docs/update-planner'],
    keywords: ['launch', 'release', 'genre', 'checklist', 'soft launch'],
  },
  {
    slug: 'case-studies',
    title: 'Case studies',
    summary:
      'Short stories of how studios use retention, funnels and tests to decide what to ship.',
    chapter: 'Shipping',
    order: 8,
    docs: ['/docs/funnels', '/docs/ab-testing', '/docs/agents'],
    keywords: ['example', 'story', 'studio', 'practice'],
  },
];

export function learnLesson(slug: string): LearnLessonMeta | undefined {
  return LEARN_LESSONS.find((lesson) => lesson.slug === slug);
}

export function learnChapters(): { chapter: string; lessons: LearnLessonMeta[] }[] {
  const map = new Map<string, LearnLessonMeta[]>();
  for (const lesson of LEARN_LESSONS) {
    const list = map.get(lesson.chapter) ?? [];
    list.push(lesson);
    map.set(lesson.chapter, list);
  }
  return [...map.entries()].map(([chapter, lessons]) => ({
    chapter,
    lessons: lessons.sort((a, b) => a.order - b.order),
  }));
}

export function searchLessons(query: string): LearnLessonMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return LEARN_LESSONS;
  const terms = q.split(/\s+/).filter(Boolean);
  return LEARN_LESSONS.filter((lesson) => {
    const hay = [lesson.title, lesson.summary, lesson.chapter, ...lesson.keywords]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => hay.includes(term));
  });
}
