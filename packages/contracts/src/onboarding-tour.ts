/**
 * The short first-run tour, shown in the Studio plugin and on the dashboard. The plugin keeps a
 * Luau copy of these slides (apps/studio-plugin/src/Tour.luau); a test keeps the two equal.
 */
export const ONBOARDING_TOUR = [
  {
    id: 'connect',
    title: 'Connect your game',
    body: 'Sign in from the shipLua plugin in Studio with a short code, and the game you have open is added to your studio.',
  },
  {
    id: 'sdk',
    title: 'Set up the SDK',
    body: 'The SDK sends what players do to shipLua. The plugin adds it for you after you approve; add your ingest key and events start arriving.',
  },
  {
    id: 'agent',
    title: 'Connect your AI',
    body: 'Two ways: your own AI tool (Codex, Claude Code, Cursor) on its own plan, or the shipLua assistant with your own Anthropic key on any plan, or shipLua credits from Pro up. Nothing in your game changes until you approve.',
  },
  {
    id: 'funnels',
    title: 'Funnels',
    body: 'See where new players drop off: joins, does the main thing, gets a reward, buys, comes back the next day. shipLua proposes the steps and adds the tracking code after you approve.',
  },
  {
    id: 'ab-tests',
    title: 'A/B tests',
    body: 'Try two values with real players, like starting coins, and keep the one that works. Tests stay drafts until you start them.',
  },
] as const;

/** Bump to show the tour again to everyone after it changes a lot. */
export const ONBOARDING_TOUR_VERSION = 2;
