import type { KnowledgeSource } from './types.js';

const ROBLOX_DOCS = 'https://create.roblox.com/docs/';

/** The public URL behind a source key. */
export function sourceUrl(source: KnowledgeSource): string {
  const colon = source.indexOf(':');
  const kind = source.slice(0, colon);
  const rest = source.slice(colon + 1);
  switch (kind) {
    case 'rbx':
      return ROBLOX_DOCS + rest;
    case 'doi':
      return `https://doi.org/${rest}`;
    case 'wiki':
      return `https://en.wikipedia.org/wiki/${rest}`;
    default:
      return rest;
  }
}

/**
 * Where the Markdown of a Roblox docs page lives. Roblox publishes its Creator Docs on GitHub
 * (Roblox/creator-docs, CC BY 4.0), which is what the monthly source check reads instead of
 * scraping the website.
 */
export function robloxDocsRawUrl(path: string): string[] {
  const base = 'https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/';
  return [`${base}${path}.md`, `${base}${path}/index.md`];
}
