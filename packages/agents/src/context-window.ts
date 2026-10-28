/**
 * Documented context windows (input tokens) for the Claude models shipLua may be configured with.
 * Unknown models return null and the app shows token counts without a percentage.
 */
export function contextWindowFor(model: string | null): number | null {
  if (!model) return null;
  if (/^claude-haiku-4-5/.test(model)) return 200_000;
  if (
    /^claude-(fable|mythos|opus|sonnet|haiku)-5/.test(model) ||
    /^claude-opus-4-[678]/.test(model) ||
    /^claude-sonnet-4-6/.test(model)
  ) {
    return 1_000_000;
  }
  return null;
}
