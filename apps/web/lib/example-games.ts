import 'server-only';
import { z } from 'zod';

/**
 * Popular public Roblox games shown on the website as examples. They are not shipLua customers
 * and the footer says so; their names, players and icons are read live from Roblox's public
 * endpoints, cached for two minutes, and treated as untrusted data.
 */

export interface ExampleGame {
  universeId: string;
  name: string;
  studio: string;
  url: string;
  playing: number;
  /** Lifetime visits and favorites, as Roblox shows them on the game page. */
  visits: number | null;
  favorites: number | null;
  /** Share of thumbs-up votes, 0 to 1, or null when Roblox did not answer. */
  likeRatio: number | null;
  /** Square 512px game icon from Roblox, when it has one. */
  iconUrl: string | null;
  /** The same icon at 256px, for small tiles; null when Roblox did not return it. */
  iconSmallUrl: string | null;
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

const CDN = /^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//;

const Games = z.object({
  data: z.array(
    z.object({
      id: z.number().int(),
      rootPlaceId: z.number().int(),
      name: z.string().max(200),
      playing: z.number().int().nonnegative().catch(0),
      visits: z.number().int().nonnegative().nullable().catch(null),
      favoritedCount: z.number().int().nonnegative().nullable().catch(null),
    }),
  ),
});

const Icons = z.object({
  data: z.array(
    z.object({
      targetId: z.number().int(),
      state: z.string(),
      imageUrl: z.string().nullable().optional(),
    }),
  ),
});

const iconsUrl = (ids: string, size: string) =>
  `https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids}&size=${size}&format=Png&isCircular=false`;

const iconMap = (icons: z.infer<typeof Icons>) =>
  new Map(
    icons.data
      .filter((i) => i.state === 'Completed' && i.imageUrl && CDN.test(i.imageUrl))
      .map((i) => [String(i.targetId), i.imageUrl ?? null]),
  );

const Votes = z.object({
  data: z.array(
    z.object({
      id: z.number().int(),
      upVotes: z.number().int().nonnegative(),
      downVotes: z.number().int().nonnegative(),
    }),
  ),
});

async function getJson<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    next: { revalidate: 120 },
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
    const [games, icons, small, votes] = await Promise.all([
      getJson(`https://games.roblox.com/v1/games?universeIds=${ids}`, Games),
      getJson(iconsUrl(ids, '512x512'), Icons).catch(() => ({ data: [] })),
      // A quarter of the bytes for the 160px game strip on phones.
      getJson(iconsUrl(ids, '256x256'), Icons).catch(() => ({ data: [] })),
      getJson(`https://games.roblox.com/v1/games/votes?universeIds=${ids}`, Votes).catch(() => ({
        data: [],
      })),
    ]);
    const likesFor = new Map(
      votes.data
        .filter((v) => v.upVotes + v.downVotes > 0)
        .map((v) => [String(v.id), v.upVotes / (v.upVotes + v.downVotes)]),
    );
    const iconFor = iconMap(icons);
    const smallIconFor = iconMap(small);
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
          visits: game.visits,
          favorites: game.favoritedCount,
          likeRatio: likesFor.get(entry.universeId) ?? null,
          iconUrl: iconFor.get(entry.universeId) ?? null,
          iconSmallUrl: smallIconFor.get(entry.universeId) ?? null,
        },
      ];
    });
  } catch {
    return [];
  }
}
