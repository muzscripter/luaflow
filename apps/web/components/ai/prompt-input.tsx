'use client';

import { ArrowUp, Loader2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { DocChip } from '@/components/library/doc-card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { isDocDrag, readDocDrag, type DraggedDoc } from '@/lib/doc-drag';
import { DocPicker } from './doc-picker';

/*
 * The message box for ShipLua's assistant. After the Prompt Input pattern in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens: it grows with the text, sends
 * on Enter (Shift+Enter for a new line), and carries its controls (model, context) in a footer.
 * With `attach`, Library docs can be dropped on it or picked with the paperclip; the assistant
 * reads them as data. Files from the computer are not accepted.
 */

const LIMIT = 2000;
const MAX_DOCS = 5;
const MAX_HEIGHT = 240;

export function PromptInput({
  onSend,
  busy,
  disabled,
  placeholder,
  autoFocus,
  header,
  footer,
  id = 'conversation-message',
  rows = 2,
  lit = false,
  hint = true,
  attach = false,
  className,
}: {
  onSend: (text: string, docIds: string[]) => void;
  busy: boolean;
  /** Accept Library docs: dropped from the Library or a doc card, or picked from a list. */
  attach?: boolean;
  disabled?: boolean;
  placeholder: string;
  autoFocus?: boolean;
  /** What the message is about, shown above the text (studio, experience, release). */
  header?: ReactNode;
  /** Controls shown left of Send, such as the model picker. */
  footer?: ReactNode;
  id?: string;
  rows?: number;
  /** The homepage's blue-lit edge, for the one main composer on a screen. */
  lit?: boolean;
  /** The Shift+Enter hint beside Send; off where space is tight. */
  hint?: boolean;
  className?: string;
}) {
  const [text, setText] = useState('');
  const [docs, setDocs] = useState<DraggedDoc[]>([]);
  const [dropping, setDropping] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const addDoc = (doc: DraggedDoc) =>
    setDocs((current) =>
      current.some((item) => item.id === doc.id) || current.length >= MAX_DOCS
        ? current
        : [...current, doc],
    );
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (value.length < 2 || disabled || busy) return;
    onSend(
      value,
      docs.map((doc) => doc.id),
    );
    setText('');
    setDocs([]);
  }
  const near = text.length > LIMIT - 300;
  return (
    <form
      onSubmit={onSubmit}
      {...(attach
        ? {
            onDragOver: (event) => {
              if (!isDocDrag(event)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
              setDropping(true);
            },
            onDragLeave: (event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setDropping(false);
              }
            },
            onDrop: (event) => {
              setDropping(false);
              const doc = readDocDrag(event);
              if (!doc) return;
              event.preventDefault();
              addDoc(doc);
            },
          }
        : {})}
      className={cn(
        'relative rounded-xl bg-bg-subtle hairline transition-shadow focus-within:shadow-[inset_0_0_0_1px_rgb(47_91_255/0.7),0_0_0_3px_rgb(47_91_255/0.12)]',
        lit && 'gloss edge-lit',
        dropping && 'shadow-[inset_0_0_0_1px_rgb(47_91_255/0.9),0_0_0_3px_rgb(47_91_255/0.18)]',
        className,
      )}
    >
      {dropping ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-accent/10 text-xs font-medium text-accent">
          Drop to attach the doc
        </div>
      ) : null}
      {header ? (
        <div className="flex flex-wrap items-center gap-1 px-3 pt-2.5 text-2xs text-fg-3">
          {header}
        </div>
      ) : null}
      {docs.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 px-3 pt-2.5" aria-label="Attached docs">
          {docs.map((doc) => (
            <DocChip
              key={doc.id}
              doc={doc}
              onRemove={() => setDocs((current) => current.filter((item) => item.id !== doc.id))}
            />
          ))}
        </div>
      ) : null}
      <label htmlFor={id} className="sr-only">
        Message
      </label>
      <textarea
        ref={area}
        id={id}
        value={text}
        maxLength={LIMIT}
        rows={rows}
        autoFocus={autoFocus}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={placeholder}
        aria-describedby={`${id}-hint`}
        className="scrollbar-thin block w-full resize-none bg-transparent px-3.5 pt-3 text-sm text-fg placeholder:text-fg-3 focus:outline-none"
      />
      <div className="flex items-center gap-1 px-2 pt-1 pb-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
          {attach ? (
            <DocPicker
              onPick={addDoc}
              picked={docs.map((doc) => doc.id)}
              disabled={disabled || docs.length >= MAX_DOCS}
            />
          ) : null}
          {footer}
        </div>
        <span
          id={`${id}-hint`}
          className={cn(
            'px-1 text-2xs tabular-nums',
            near ? 'text-warn' : 'text-fg-4',
            near || hint ? 'hidden sm:inline' : 'sr-only',
          )}
        >
          {near ? `${LIMIT - text.length} left` : 'Shift+Enter for a new line'}
        </span>
        <Button
          type="submit"
          size="sm"
          variant="brand"
          aria-label="Send"
          disabled={busy || disabled || text.trim().length < 2}
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowUp aria-hidden />}
          Send
        </Button>
      </div>
    </form>
  );
}
