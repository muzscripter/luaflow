/**
 * Changes the agent wants to make, held until the person says apply or skip in the terminal,
 * and the undo steps for the ones they applied. Used for Studio MCP edits (no approval step of
 * their own) and for the shipLua plugin's propose_changes (the plugin may ask again in Studio).
 */

export interface Preview {
  /** "Edit", "New script", "Playtest"... */
  title: string;
  /** What it changes: a script path, or a short summary. */
  target: string;
  /** Who carries it out: "Studio" (Roblox Studio MCP) or "Plugin" (the shipLua plugin). */
  source: string;
  /** Diff lines starting with "+ ", "- ", "  " or "@@". */
  diff: string[];
  /** Lines shown as they are when no diff could be made. */
  raw: string[];
  note: string | null;
  /** Whether /undo can revert it from the terminal; set by the agent loop before asking. */
  undoable?: boolean;
  /** The separate edits inside one change, each kept, dropped or edited on its own. */
  parts?: Part[];
}

/** One edit inside a change: its diff, and the new text "e" opens in the editor. */
export interface Part {
  diff: string[];
  text: string;
}

/** What the person chose for one part: keep it (with their own text, if they edited it) or drop it. */
export interface PartChoice {
  keep: boolean;
  text?: string;
}

export interface UndoStep {
  label: string;
  /** Only Ctrl+Z in Studio undoes it; /undo just says so. */
  studioOnly?: boolean;
  run(): Promise<unknown>;
}

export interface Staged {
  preview: Preview;
  apply(): Promise<unknown>;
  /** null when this change cannot be undone from the terminal. */
  undo: UndoStep | null;
  /** The same change with only the parts the person kept; null when none are left. */
  restage?(choices: PartChoice[]): Staged | null;
}

export type Decision = 'apply' | 'skip' | { parts: PartChoice[] };

/** What the model reads next to the result when the person kept only some parts or edited them. */
export function partsNote(choices: PartChoice[]): string | null {
  const kept = choices.filter((choice) => choice.keep).length;
  const edited = choices.filter((choice) => choice.keep && choice.text !== undefined).length;
  if (kept === choices.length && edited === 0) return null;
  const parts = [`The person applied ${kept} of ${choices.length} edits`];
  if (edited > 0) parts.push(`and changed the new text of ${edited} before applying`);
  return `${parts.join(' ')}. Read the script again before changing it further; do not redo the edits they dropped unless they ask.`;
}

/** Asks the person about one staged change. */
export type Gate = (preview: Preview, signal?: AbortSignal) => Promise<Decision>;

/** Thrown by an undo step whose change never landed: it is dropped, not kept for another try. */
export class NothingToUndo extends Error {}

/** Applied changes this session, newest last. */
export class UndoStack {
  private readonly steps: UndoStep[] = [];

  push(step: UndoStep): void {
    this.steps.push(step);
    if (this.steps.length > 50) this.steps.shift();
  }

  /** A change /undo can't revert: /undo then says so instead of reverting an older change. */
  pushStudioOnly(label: string): void {
    this.push({
      label,
      studioOnly: true,
      run: () =>
        Promise.reject(
          new NothingToUndo(
            `${label} can only be undone with Ctrl+Z in Studio. /undo again reaches the change before it.`,
          ),
        ),
    });
  }

  /** Undoes changes until `size` are left (for /rewind); stops at the first that fails. */
  async rewindTo(
    size: number,
  ): Promise<{ undone: string[]; studioOnly: string[]; failed: string | null }> {
    const undone: string[] = [];
    const studioOnly: string[] = [];
    while (this.steps.length > Math.max(0, size)) {
      try {
        const done = await this.undo();
        if (done) undone.push(done.label);
      } catch (error) {
        if (error instanceof NothingToUndo) {
          studioOnly.push(error.message);
          continue;
        }
        return {
          undone,
          studioOnly,
          failed: error instanceof Error ? error.message : String(error),
        };
      }
    }
    return { undone, studioOnly, failed: null };
  }

  get size(): number {
    return this.steps.length;
  }

  peek(): UndoStep | null {
    return this.steps.at(-1) ?? null;
  }

  /** Undoes the newest change; null when there is nothing to undo. */
  async undo(): Promise<{ label: string; result: unknown } | null> {
    const step = this.steps.pop();
    if (!step) return null;
    try {
      return { label: step.label, result: await step.run() };
    } catch (error) {
      if (!(error instanceof NothingToUndo)) this.steps.push(step);
      throw error;
    }
  }
}

/** What the model reads when the person skipped a change. */
export const SKIPPED =
  'The person skipped this change in the terminal. Nothing was changed. Do not retry it unless they ask; say what you would do instead.';
export const PLAN_ONLY =
  'Plan mode is on: nothing was changed. Describe the change as a plan; the person turns plan mode off with /plan to build it.';
export const NO_TERMINAL =
  'This change needs the person to review it in a terminal (shiplua chat). Nothing was changed.';

/** Where things stood before one message: /rewind goes back to it. */
export interface Checkpoint {
  /** The message as the person typed it. */
  label: string;
  /** Applied changes on the undo list before this message ran. */
  undoSize: number;
  /** Messages in the conversation before this one. */
  messages: number;
  at: number;
}

export function checkpointLabel(point: Checkpoint): string {
  const text = point.label.replace(/\s+/g, ' ').trim();
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
}
