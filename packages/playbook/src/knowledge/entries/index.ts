import type { KnowledgeEntry } from '../types.js';
import { ANALYTICS } from './analytics.js';
import { AUDIENCE } from './audience.js';
import { CORE_LOOP, ONBOARDING, PROGRESSION } from './design.js';
import { DIAGNOSIS } from './diagnosis.js';
import { GENRES } from './genres.js';
import { ACQUISITION, DISCOVERY, SOCIAL } from './growth.js';
import { ECONOMY, MONETIZATION } from './money.js';
import { EXPERIMENTS, PERFORMANCE, UX } from './ops.js';
import { PSYCHOLOGY } from './psychology.js';
import { LIVEOPS, RETENTION } from './retention-liveops.js';
import { PLATFORM_RULES } from './rules.js';

/** Every knowledge entry, grouped by domain. */
export const KNOWLEDGE_ENTRIES: readonly KnowledgeEntry[] = [
  ...PSYCHOLOGY,
  ...CORE_LOOP,
  ...ONBOARDING,
  ...PROGRESSION,
  ...RETENTION,
  ...LIVEOPS,
  ...MONETIZATION,
  ...ECONOMY,
  ...SOCIAL,
  ...DISCOVERY,
  ...ACQUISITION,
  ...ANALYTICS,
  ...DIAGNOSIS,
  ...AUDIENCE,
  ...PERFORMANCE,
  ...EXPERIMENTS,
  ...UX,
  ...PLATFORM_RULES,
  ...GENRES,
];
