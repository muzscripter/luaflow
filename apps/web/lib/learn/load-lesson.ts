import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { learnLesson, type LearnLessonMeta } from './catalog';

export interface LoadedLesson {
  meta: LearnLessonMeta;
  body: string;
}

/** Stable path from this module → `apps/web/content/learn`, independent of process cwd. */
const CONTENT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../content/learn');

/** Read one Learn MDX file (frontmatter is optional; slug comes from the catalog). */
export function loadLesson(slug: string): LoadedLesson | null {
  const meta = learnLesson(slug);
  if (!meta) return null;
  try {
    const raw = readFileSync(join(CONTENT_DIR, `${slug}.mdx`), 'utf8');
    return { meta, body: stripFrontmatter(raw) };
  } catch {
    return null;
  }
}

function stripFrontmatter(source: string): string {
  if (!source.startsWith('---')) return source.trim();
  const end = source.indexOf('\n---', 3);
  if (end === -1) return source.trim();
  return source.slice(end + 4).trim();
}
