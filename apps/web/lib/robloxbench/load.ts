import leaderboard from './leaderboard.json';
import manifest from './manifest.json';

export type RobloxBenchRun = {
  runId: string;
  model: string;
  provider: string;
  startedAt: string;
  finishedAt: string;
  taskCount: number;
  passed: number;
  failed: number;
  skipped: number;
  score: number;
  byCategory: Record<
    string,
    { passed: number; failed: number; skipped: number; score: number | null }
  >;
  notes?: string;
};

export type RobloxBenchLeaderboard = {
  schemaVersion: number;
  suite: string;
  suiteVersion: string;
  updatedAt: string | null;
  runs: RobloxBenchRun[];
};

export type RobloxBenchManifest = {
  suite: string;
  version: string;
  taskCount: number;
  categories: string[];
  categoryLabels: Record<string, string>;
};

/** Public leaderboard file. Empty `runs` means no published results yet. */
export function getRobloxBenchLeaderboard(): RobloxBenchLeaderboard {
  return leaderboard;
}

export function getRobloxBenchManifest(): RobloxBenchManifest {
  return manifest;
}

export function formatPassRate(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score)) return '—';
  return `${(score * 100).toFixed(1)}%`;
}
