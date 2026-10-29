'use client';

import { ArrowUp, Loader2, Upload } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DocChip } from '@/components/library/doc-card';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { CHAT_FILE_ACCEPT, extractChatFile } from '@/lib/chat-files';
import { cn } from '@/lib/cn';
import { isDocDrag, readDocDrag, type DraggedDoc } from '@/lib/doc-drag';
import { MESSAGE_LIMIT } from '@/lib/message-limit';
import { DocPicker } from './doc-picker';

/*
 * The message box for shipLua's assistant. After the Prompt Input pattern in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens: it grows with the text, sends
 * on Enter (Shift+Enter for a new line), and carries its controls (model, context) in a footer.
 * With `attach`, Library docs can be dropped or picked, and local files (txt/md/csv and stubs for
 * pdf/doc/xlsx/images) become Library NOTES with untrusted extracts the assistant reads as data.
 */

const LIMIT = MESSAGE_LIMIT;
const MAX_DOCS = 5;
const MAX_HEIGHT = 240;

export function PromptInput({
  onSend,
  busy,
  disabled,
  placeholder,
  autoFocus,
  header,
  chip,
  allowEmpty = false,
  sendLabel,
  footer,
  id = 'conversation-message',
  rows = 2,
  lit = false,
  hint = true,
  attach = false,
  className,
  value,
  onValueChange,
  reserve = 0,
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
  /** A removable chip above the text, such as a picked topic that is sent with the message. */
  chip?: ReactNode;
  /** Let Send work with no typed text (a chip carries the question). */
  allowEmpty?: boolean;
  /** Send button text; defaults to Send. */
  sendLabel?: string;
  /** Controls shown left of Send, such as the model picker. */
  footer?: ReactNode;
  id?: string;
  rows?: number;
  /** The homepage's blue-lit edge, for the one main composer on a screen. */
  lit?: boolean;
  /** The Shift+Enter hint beside Send; off where space is tight. */
  hint?: boolean;
  className?: string;
  /** Controlled draft text (e.g. specialist toolkit prefills). */
  value?: string;
  onValueChange?: (next: string) => void;
  /** Characters already taken from the limit by text sent with the message (a picked starter). */
  reserve?: number;
}) {
  const { org, csrfToken } = useOrg();
  const [uncontrolled, setUncontrolled] = useState('');
  const controlled = value !== undefined;
  const text = controlled ? value : uncontrolled;
  const setText = (next: string | ((current: string) => string)) => {
    if (controlled) {
      onValueChange?.(typeof next === 'function' ? next(value) : next);
      return;
    }
    setUncontrolled(next);
  };
  const [docs, setDocs] = useState<DraggedDoc[]>([]);
  const [dropping, setDropping] = useState(false);
  const [uploading, setUploading] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const addDoc = (doc: DraggedDoc) =>
    setDocs((current) =>
      current.some((item) => item.id === doc.id) || current.length >= MAX_DOCS
        ? current
        : [...current, doc],
    );
  async function onFiles(list: FileList | null) {
    if (!list || !attach || disabled || docs.length >= MAX_DOCS) return;
    setUploading(true);
    try {
      for (const file of [...list].slice(0, MAX_DOCS - docs.length)) {
        const drafted = await extractChatFile(file);
        const created = await apiFetch<{
          doc: { id: string; title: string; kind: DraggedDoc['kind'] };
        }>(`/orgs/${org.id}/docs`, {
          method: 'POST',
          csrfToken,
          body: {
            kind: drafted.kind,
            title: drafted.title,
            body: drafted.body,
          },
        });
        addDoc({ id: created.doc.id, title: created.doc.title, kind: created.doc.kind });
      }
    } catch {
      // Leave a short hint in the box rather than a toast dependency here.
      setText((current) =>
        current.trim()
          ? current
          : 'That file could not be attached. Use TXT, MD, CSV, PDF, DOC/DOCX, XLSX or an image under 2 MB.',
      );
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  const room = Math.max(0, LIMIT - reserve);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if ((value.length < 2 && !allowEmpty) || disabled || busy || value.length > room) return;
    onSend(
      value,
      docs.map((doc) => doc.id),
    );
    setText('');
    setDocs([]);
  }
  const over = text.trim().length > room || reserve > LIMIT;
  const near = text.length > room - 300;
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
      {chip ? <div className="flex flex-wrap gap-1.5 px-3 pt-2.5">{chip}</div> : null}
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
        maxLength={room}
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
            <>
              <DocPicker
                onPick={addDoc}
                picked={docs.map((doc) => doc.id)}
                disabled={disabled || uploading || docs.length >= MAX_DOCS}
              />
              <button
                type="button"
                aria-label="Attach a file"
                title="Attach a file (TXT, MD, CSV, PDF, DOC, XLSX, image)"
                disabled={disabled || uploading || docs.length >= MAX_DOCS}
                onClick={() => fileInput.current?.click()}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 aria-hidden className="size-3.5 animate-spin" />
                ) : (
                  <Upload aria-hidden className="size-3.5" />
                )}
                <span className="hidden sm:inline">File</span>
              </button>
              <input
                ref={fileInput}
                type="file"
                accept={CHAT_FILE_ACCEPT}
                className="sr-only"
                multiple
                onChange={(event) => void onFiles(event.target.files)}
              />
            </>
          ) : null}
          {footer}
        </div>
        <span
          id={`${id}-hint`}
          className={cn(
            'px-1 text-2xs tabular-nums',
            over ? 'text-danger' : near ? 'text-status-warn' : 'text-fg-4',
          )}
        >
          {Math.min(reserve, LIMIT) + text.length} / {LIMIT}
          {hint && !over && !near ? (
            <span className="hidden sm:inline"> · Shift+Enter for a new line</span>
          ) : null}
        </span>
        <Button
          type="submit"
          size="sm"
          variant="brand"
          aria-label={sendLabel ?? 'Send'}
          disabled={busy || disabled || over || (text.trim().length < 2 && !allowEmpty)}
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowUp aria-hidden />}
          {sendLabel ?? 'Send'}
        </Button>
      </div>
      {over ? (
        <p role="alert" className="px-3.5 pb-2 text-2xs text-danger">
          Too long to send with the picked topic. Shorten your text.
        </p>
      ) : null}
    </form>
  );
}
