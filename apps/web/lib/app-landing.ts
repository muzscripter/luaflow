/**
 * Where `/app` sends a signed-in member. One studio opens Home directly so the real
 * Command Center is the first paint; several studios keep the picker.
 */
export function resolveAppLanding(args: {
  orgCount: number;
  singleSlug?: string;
  onboarded: boolean;
  /** Where this browser last was inside a studio, e.g. "/app/acme/experiences/1/health". */
  lastPlace?: string | null;
  /** Slugs of the studios the member belongs to now. */
  slugs?: readonly string[];
}): string {
  if (args.orgCount === 0) {
    return args.onboarded ? '/app/new' : '/app/welcome';
  }
  const last = lastPlaceIn(args.lastPlace, args.slugs ?? []);
  if (last) return last;
  if (args.orgCount === 1 && args.singleSlug) {
    return `/app/${args.singleSlug}`;
  }
  return '/app/studios';
}

/**
 * The last page, if it is still inside one of the member's studios: reopening the app lands on
 * the same game and tab. Anything else (another studio, an odd value) is ignored.
 */
export function lastPlaceIn(place: string | null | undefined, slugs: readonly string[]) {
  if (!place) return null;
  const match = /^\/app\/([\w-]+)(?:[/?#]|$)/.exec(place);
  if (!match || !slugs.includes(match[1]!)) return null;
  if (!/^\/app\/[\w./?=&%#-]*$/.test(place) || place.includes('//') || place.length > 300) {
    return null;
  }
  return place;
}

export const LAST_PLACE_KEY = 'lf:last-place';
