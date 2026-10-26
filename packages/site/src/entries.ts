/**
 * Games and studios shown on the public homepage. Edit this list to change them.
 *
 * Only add a studio or game whose owner has agreed to be shown. Numbers are never written here:
 * player counts and visits are read live from Roblox by universe ID.
 */
export interface ShowcaseEntry {
  /** Roblox universe ID (Creator Hub > experience > the number in the URL). */
  universeId: string;
  studio: string;
  /** Optional display name; Roblox's own name is used when omitted. */
  name?: string;
}

export const SHOWCASE_GAMES: readonly ShowcaseEntry[] = [
  { universeId: '9891453691', studio: 'Boss Studio', name: 'Scoped FPS' },
];

/** Studios for the scrolling strip. Studios with games above are added automatically. */
export const SHOWCASE_STUDIOS: readonly string[] = [];
