import type { InsightMetricId } from '@luaflow/contracts';

/**
 * The knowledge base's chapters. Broader than the playbook topics: the playbook is a short list of
 * ideas a game can adopt; the knowledge base is what a professional Roblox game analyst knows.
 */
export const KNOWLEDGE_DOMAINS = [
  { id: 'psychology', title: 'Player psychology and motivation' },
  { id: 'core-loop', title: 'Core loop and game feel' },
  { id: 'onboarding', title: 'Onboarding and the first session' },
  { id: 'progression', title: 'Progression, goals and pacing' },
  { id: 'retention', title: 'Retention and habits' },
  { id: 'liveops', title: 'LiveOps, updates and events' },
  { id: 'monetization', title: 'Monetization and pricing' },
  { id: 'economy', title: 'Virtual economy balance' },
  { id: 'social', title: 'Social play, community and virality' },
  { id: 'discovery', title: 'Discovery and the recommendation algorithm' },
  { id: 'acquisition', title: 'Acquisition: ads, thumbnails and promotion' },
  { id: 'analytics', title: 'Metrics: definitions and how to read them' },
  { id: 'diagnosis', title: 'Why numbers move: telling causes apart' },
  { id: 'audience', title: 'Audience, demographics and positioning' },
  { id: 'performance', title: 'Performance, stability and devices' },
  { id: 'experiments', title: 'A/B tests and live configs' },
  { id: 'ux', title: 'UI, UX and accessibility' },
  { id: 'platform-rules', title: 'Roblox rules, safety and ethics' },
  { id: 'genres', title: 'Genre notes' },
] as const;

export type KnowledgeDomainId = (typeof KNOWLEDGE_DOMAINS)[number]['id'];
export const KNOWLEDGE_DOMAIN_IDS = KNOWLEDGE_DOMAINS.map((domain) => domain.id) as [
  KnowledgeDomainId,
  ...KnowledgeDomainId[],
];

/** Genres as players and the Roblox genre list name them, kept coarse on purpose. */
export const KNOWLEDGE_GENRES = [
  'obby',
  'simulator',
  'tycoon',
  'roleplay',
  'horror',
  'shooter',
  'battlegrounds',
  'tower-defense',
  'rpg',
  'survival',
  'sports-racing',
  'social-hangout',
  'party-minigame',
  'puzzle',
  'pet-collection',
  'strategy',
] as const;
export type KnowledgeGenre = (typeof KNOWLEDGE_GENRES)[number];

/**
 * Where an entry's claims come from. Short keys keep entries readable and let the monthly check
 * know what to fetch:
 * - `rbx:<path>`: an official Roblox Creator Docs page, create.roblox.com/docs/<path>
 * - `doi:<doi>`: a peer-reviewed paper
 * - `wiki:<Title>`: a Wikipedia article, for well known concepts
 * - `url:<https url>`: any other page
 */
export type KnowledgeSource =
  `rbx:${string}` | `doi:${string}` | `wiki:${string}` | `url:${string}`;

/** One thing a Roblox game analyst knows, in shipLua's own words. */
export interface KnowledgeEntry {
  /** Stable id, cited as "knowledge:<id>". */
  id: string;
  domain: KnowledgeDomainId;
  title: string;
  /** What it is and why it matters, in two to five sentences. */
  body: string;
  /** What a team can do about it. */
  actions?: readonly string[];
  /** How it shows up in data, and which shipLua tool reads it. */
  signals?: readonly string[];
  /** Extra search words: synonyms, slang, metric names. */
  tags?: readonly string[];
  /** Only relevant to these genres; absent means any game. */
  genres?: readonly KnowledgeGenre[];
  /** Roblox metrics it usually moves. */
  metrics?: readonly InsightMetricId[];
  sources: readonly KnowledgeSource[];
  /** Set when a fact can change (a Roblox rule, limit, price or algorithm detail). */
  verify?: string;
}

/** When the entries were last checked against their sources. */
export const KNOWLEDGE_CHECKED_AT = '2026-11-01';

export const KNOWLEDGE_NOTE =
  'General knowledge written by shipLua from official Roblox Creator Docs and published research, not measurements of your game. Numbers about your game come from your own data and Market.';
