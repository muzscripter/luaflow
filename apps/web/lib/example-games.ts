import 'server-only';
import { z } from 'zod';

/**
 * Popular public Roblox games shown on the website as examples. They are not ShipLua customers
 * and the page says so; their names, players and pictures are read live from Roblox's public
 * endpoints, cached for a minute, and treated as untrusted data.
 */

export interface ExampleGame {
  universeId: string;
  name: string;
  studio: string;
  url: string;
  playing: number;
  media: string[];
}

const EXAMPLES: readonly { universeId: string; studio: string }[] = [
  { universeId: '1686885941', studio: 'Voldex' },
  { universeId: '66654135', studio: 'Nikilis' },
  { universeId: '7709344486', studio: 'Brazilian Spyder' },
  { universeId: '383310974', studio: 'Uplift Games' },
  { universeId: '6035872082', studio: 'Nosniy Games' },
  { universeId: '7326934954', studio: "Grandma's Favourite Games" },
  { universeId: '994732206', studio: 'Gamer Robot' },
  { universeId: '5203828273', studio: 'Dress To Impress' },
  { universeId: '5750914919', studio: 'Fisching' },
  { universeId: '3808081382', studio: 'Yielding Arts' },
  { universeId: '2440500124', studio: 'LSPLASH' },
  { universeId: '7436755782', studio: 'The Garden Game' },
];

const PICTURES_PER_GAME = 3;
const CDN = /^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//;

const Games = z.object({
  data: z.array(
    z.object({
      id: z.number().int(),
      rootPlaceId: z.number().int(),
      name: z.string().max(200),
      playing: z.number().int().nonnegative().catch(0),
    }),
  ),
});

const Thumbnails = z.object({
  data: z.array(
    z.object({
      universeId: z.number().int(),
      thumbnails: z
        .array(z.object({ state: z.string(), imageUrl: z.string().nullable().optional() }))
        .catch([]),
    }),
  ),
});

async function getJson<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Roblox responded ${response.status}`);
  return schema.parse(await response.json());
}

/** Roblox names carry event emoji and tags like "[🎃]"; keep the plain title. */
function cleanName(name: string): string {
  return (
    name
      .replace(/\[[^\]]*\]/g, '')
      .replace(/[^\p{L}\p{N}\s'!&:.-]/gu, '')
      .replace(/\s+/g, ' ')
      .trim() || name
  );
}

/** The example games with live numbers, or an empty list when Roblox cannot be reached. */
export async function getExampleGames(): Promise<ExampleGame[]> {
  const ids = EXAMPLES.map((entry) => entry.universeId).join(',');
  try {
    const [games, thumbnails] = await Promise.all([
      getJson(`https://games.roblox.com/v1/games?universeIds=${ids}`, Games),
      getJson(
        `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${ids}&countPerUniverse=${PICTURES_PER_GAME}&defaults=true&size=768x432&format=Png&isCircular=false`,
        Thumbnails,
      ).catch(() => ({ data: [] })),
    ]);
    const mediaFor = new Map(
      thumbnails.data.map((entry) => [
        String(entry.universeId),
        entry.thumbnails
          .filter((t) => t.state === 'Completed' && t.imageUrl && CDN.test(t.imageUrl))
          .map((t) => t.imageUrl ?? ''),
      ]),
    );
    const byId = new Map(games.data.map((game) => [String(game.id), game]));
    return EXAMPLES.flatMap((entry) => {
      const game = byId.get(entry.universeId);
      if (!game) return [];
      return [
        {
          universeId: entry.universeId,
          name: cleanName(game.name),
          studio: entry.studio,
          url: `https://www.roblox.com/games/${game.rootPlaceId}`,
          playing: game.playing,
          media: mediaFor.get(entry.universeId) ?? [],
        },
      ];
    });
  } catch {
    return [];
  }
}
