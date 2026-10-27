import { Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';

/*
 * A conversation checkpoint, drawn as a labelled rule between messages. After the Checkpoint
 * pattern in Vercel's AI Elements (https://elements.ai-sdk.dev, Apache-2.0). It marks a point in
 * this chat only: restoring hides later messages from ShipLua and winds its notes back. It is not
 * a Git checkpoint and never touches tasks, plans, releases or code, and the copy says so.
 */
export function Checkpoint({
  label,
  later,
  confirming,
  busy,
  onRestore,
  onCancel,
  onConfirm,
  onRemove,
}: {
  label: string;
  /** Messages after this point that restoring would set aside. */
  later: number;
  confirming: boolean;
  busy: boolean;
  onRestore: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-2xs text-fg-3">
      <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />
      <span
        className="inline-flex items-center gap-1 rounded-full bg-bg-subtle px-2 py-0.5 text-fg-2 hairline"
        title="A conversation checkpoint. It does not undo tasks, releases or code."
      >
        <Bookmark aria-hidden className="size-3 text-accent" />
        {label}
      </span>
      {confirming ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>
            Set aside {later} later {later === 1 ? 'message' : 'messages'}? Only this conversation
            rewinds. Tasks, plans and code stay as they are.
          </span>
          <Button size="sm" variant="secondary" disabled={busy} onClick={onConfirm}>
            Restore
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </span>
      ) : (
        <>
          {later > 0 ? (
            <button
              type="button"
              className="hover:text-fg-2 hover:underline"
              disabled={busy}
              onClick={onRestore}
            >
              Restore conversation to here
            </button>
          ) : null}
          <button type="button" className="hover:text-fg-2 hover:underline" onClick={onRemove}>
            Remove
          </button>
        </>
      )}
      <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />
    </div>
  );
}
