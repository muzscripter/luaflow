import type { MarketSocialLink } from '@luaflow/contracts';

type Kind = MarketSocialLink['kind'];

// Handles and invite codes only: the URL we return is rebuilt from them, never echoed.
const PATTERNS: { kind: Kind; re: RegExp; url: (m: string) => string }[] = [
  {
    kind: 'discord',
    re: /(?:discord(?:app)?\.com\/invite|discord\.gg)\/([a-z0-9-]{2,32})/gi,
    url: (m) => `https://discord.gg/${m}`,
  },
  {
    kind: 'x',
    re: /(?:twitter|x)\.com\/(?!intent|share|home|i\/)([a-z0-9_]{1,15})\b/gi,
    url: (m) => `https://x.com/${m}`,
  },
  {
    kind: 'youtube',
    re: /youtube\.com\/@([a-z0-9._-]{2,40})/gi,
    url: (m) => `https://www.youtube.com/@${m}`,
  },
  {
    kind: 'tiktok',
    re: /tiktok\.com\/@([a-z0-9._]{2,24})/gi,
    url: (m) => `https://www.tiktok.com/@${m}`,
  },
  {
    kind: 'twitch',
    re: /twitch\.tv\/([a-z0-9_]{3,25})\b/gi,
    url: (m) => `https://www.twitch.tv/${m}`,
  },
  {
    kind: 'guilded',
    re: /guilded\.gg\/([a-z0-9-]{2,40})/gi,
    url: (m) => `https://www.guilded.gg/${m}`,
  },
  {
    kind: 'instagram',
    re: /instagram\.com\/([a-z0-9._]{2,30})\b/gi,
    url: (m) => `https://www.instagram.com/${m}`,
  },
];

/**
 * Social links written into a public game or group description. Roblox filters most links out
 * of descriptions and keeps its own social-link lists behind sign-in, so this is often empty.
 */
export function socialLinks(text: string | null, from: 'game' | 'group'): MarketSocialLink[] {
  if (!text) return [];
  const out: MarketSocialLink[] = [];
  const seen = new Set<string>();
  for (const p of PATTERNS) {
    for (const match of text.slice(0, 8000).matchAll(p.re)) {
      const handle = match[1]?.replace(/[._-]+$/, '');
      if (!handle) continue;
      const url = p.url(handle);
      if (seen.has(url.toLowerCase())) continue;
      seen.add(url.toLowerCase());
      out.push({ kind: p.kind, url, from });
      if (out.length >= 8) return out;
    }
  }
  return out;
}

/** Stored links, parsed back defensively: the column is ours but JSON is untyped. */
export function storedLinks(value: unknown): MarketSocialLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v: unknown) => {
    if (typeof v !== 'object' || v === null) return [];
    const { kind, url, from } = v as Record<string, unknown>;
    if (typeof kind !== 'string' || typeof url !== 'string') return [];
    if (!PATTERNS.some((p) => p.kind === kind) || !url.startsWith('https://')) return [];
    return [{ kind: kind as Kind, url, from: from === 'group' ? 'group' : 'game' } as const];
  });
}

/**
 * Average minutes per visit from Little's law: people playing = visits per minute x minutes
 * per visit. Roblox counts a visit per join, so rejoins pull it down; it is an estimate.
 */
export function visitMinutes(avgPlayers: number | null, visitsPerDay: number | null) {
  if (avgPlayers === null || visitsPerDay === null || visitsPerDay < 100 || avgPlayers < 5) {
    return null;
  }
  const minutes = (avgPlayers * 1440) / visitsPerDay;
  return minutes >= 0.5 && minutes <= 600 ? Math.round(minutes * 10) / 10 : null;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1 ? sorted[mid] : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return Math.round(value ?? 0);
}

const STOP = new Set(
  `the and for you your with from new update updated event events free game games simulator sim
  obby tycoon roblox rp roleplay beta alpha test testing official edition version mode modes
  of in on to a an or by my our its it is are be all at as up out get got best top big
  vs x2 x5 x10 2x 3x 5x 10x hd`.split(/\s+/),
);

/**
 * Words that may name a game's theme ("bike", "horror"). Strips bracketed tags like [UPDATE],
 * emoji and numbers; folds a trailing plural "s". Common filler words are left out; genre words
 * like "obby" and "tycoon" come from Roblox's subgenres instead.
 */
export function themeWords(name: string): string[] {
  const words = name
    .toLowerCase()
    .replace(/[[({][^\])}]*[\])}]/g, ' ')
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/[\s'-]+/)
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .filter((w) => w.length >= 3 && !STOP.has(w));
  return [...new Set(words)];
}
