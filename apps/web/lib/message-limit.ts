/** The longest message the assistant accepts, and how a picked toolkit starter counts against it. */
export const MESSAGE_LIMIT = 2000;

const SEPARATOR = '\n\n';

/** The text sent: the starter (if any) first, then what the person typed. Never truncated. */
export function combineStarter(starter: string | null | undefined, text: string): string {
  return starter ? [starter, text].filter(Boolean).join(SEPARATOR) : text;
}

/** Characters the starter takes from the limit, including the gap before the typed text. */
export function starterReserve(starter: string | null | undefined): number {
  return starter ? starter.length + SEPARATOR.length : 0;
}

/** Characters the person can type once the starter is reserved (0 when the starter fills the limit). */
export function typedRoom(starter: string | null | undefined): number {
  return Math.max(0, MESSAGE_LIMIT - starterReserve(starter));
}

/** True when the combined message fits the limit and can be sent as is. */
export function fitsLimit(starter: string | null | undefined, text: string): boolean {
  return combineStarter(starter, text.trim()).length <= MESSAGE_LIMIT;
}
