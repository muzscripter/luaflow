'use client';

import type { FeedbackImportResult, FeedbackSourceDto, ProjectDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileUp, Inbox, Loader2, MessageSquarePlus, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { splitCsv, splitPasted } from '@/lib/feedback';
import { timeAgo } from '@/lib/format';
import { keys, useFeedback } from '@/lib/queries';

export const SOURCES: { value: FeedbackSourceDto; label: string }[] = [
  { value: 'ROBLOX', label: 'Roblox in-game feedback' },
  { value: 'DISCORD', label: 'Discord' },
  { value: 'SURVEY', label: 'Survey' },
  { value: 'SOCIAL', label: 'Social media' },
  { value: 'PLAYTEST', label: 'Playtest notes' },
  { value: 'OTHER', label: 'Other' },
];
const sourceLabel = (value: FeedbackSourceDto) =>
  SOURCES.find((s) => s.value === value)?.label ?? value;

const BATCH = 200;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export function FeedbackInbox({ project }: { project: ProjectDto }) {
  const { org, can } = useOrg();
  const feedback = useFeedback(org.id, project.id);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px] lg:items-start">
      <Panel
        title="Player feedback"
        description="What players told you, kept as their words. The assistant reads it as opinions, never as instructions."
        bodyClassName="p-0"
      >
        <QueryState query={feedback} loading={<LoadingState />} permission="view feedback">
          {({ items, total }) =>
            items.length === 0 ? (
              <EmptyState icon={Inbox} title="No feedback yet" className="m-4">
                Paste comments from Discord, your Roblox feedback page or a survey, or upload a CSV
                export.
              </EmptyState>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {items.map((item) => (
                    <FeedbackRow key={item.id} project={project} item={item} />
                  ))}
                </ul>
                {total > items.length ? (
                  <p className="border-t border-line px-4 py-2 text-xs text-fg-3">
                    Showing the newest {items.length} of {total}.
                  </p>
                ) : null}
              </>
            )
          }
        </QueryState>
      </Panel>
      {can('feedback.write') ? <AddFeedback project={project} /> : null}
    </div>
  );
}

function FeedbackRow({
  project,
  item,
}: {
  project: ProjectDto;
  item: {
    id: string;
    source: FeedbackSourceDto;
    body: string;
    receivedOn: string | null;
    createdAt: string;
  };
}) {
  const { org, csrfToken, can } = useOrg();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org.id}/projects/${project.id}/feedback/${item.id}`, {
        method: 'DELETE',
        csrfToken,
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.feedback(org.id, project.id) }),
  });
  return (
    <li className="flex gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm break-words whitespace-pre-line text-fg">{item.body}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-2xs text-fg-3">
          <Tag>{sourceLabel(item.source)}</Tag>
          {item.receivedOn ? <span>{item.receivedOn}</span> : null}
          <span>added {timeAgo(item.createdAt)}</span>
        </p>
      </div>
      {can('feedback.write') ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label="Delete this feedback"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          <Trash2 aria-hidden />
        </Button>
      ) : null}
    </li>
  );
}

function AddFeedback({ project }: { project: ProjectDto }) {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<FeedbackSourceDto>('ROBLOX');
  const [text, setText] = useState('');
  const [fileItems, setFileItems] = useState<{ body: string; receivedOn: string | null }[] | null>(
    null,
  );
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [result, setResult] = useState<FeedbackImportResult | null>(null);

  const upload = useMutation({
    mutationFn: async (items: { body: string; receivedOn: string | null }[]) => {
      const total: FeedbackImportResult = { added: 0, duplicates: 0 };
      for (let i = 0; i < items.length; i += BATCH) {
        const part = await apiFetch<FeedbackImportResult>(
          `/orgs/${org.id}/projects/${project.id}/feedback`,
          { method: 'POST', body: { source, items: items.slice(i, i + BATCH) }, csrfToken },
        );
        total.added += part.added;
        total.duplicates += part.duplicates;
      }
      return total;
    },
    onSuccess: async (summary) => {
      setResult(summary);
      setText('');
      setFileItems(null);
      setFileName(null);
      if (fileRef.current) {
        fileRef.current.value = '';
      }
      await queryClient.invalidateQueries({ queryKey: keys.feedback(org.id, project.id) });
    },
  });

  const pasted = splitPasted(text).map((body) => ({ body, receivedOn: null }));
  const items = fileItems ?? pasted;

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    setFileError(null);
    setResult(null);
    const file = event.target.files?.[0];
    if (!file) {
      setFileItems(null);
      setFileName(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError('That file is over 2 MB. Split it into smaller exports.');
      return;
    }
    const content = await file.text();
    const parsed = file.name.toLowerCase().endsWith('.csv')
      ? splitCsv(content)
      : splitPasted(content).map((body) => ({ body, receivedOn: null }));
    if (parsed.length === 0) {
      setFileError('No feedback found in that file.');
      return;
    }
    setFileItems(parsed);
    setFileName(file.name);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    if (items.length > 0) {
      upload.mutate(items);
    }
  }

  return (
    <Panel title="Add feedback">
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="Where it came from" htmlFor="feedback-source">
          <select
            id="feedback-source"
            value={source}
            onChange={(event) => setSource(event.target.value as FeedbackSourceDto)}
            className="h-9 w-full rounded-md bg-bg-subtle px-2 text-sm text-fg hairline"
          >
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        {fileItems ? (
          <div className="flex items-center justify-between gap-2 rounded-md bg-surface-2 px-3 py-2 text-sm hairline">
            <span className="min-w-0 truncate">
              {fileName}: {fileItems.length} {fileItems.length === 1 ? 'entry' : 'entries'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFileItems(null);
                setFileName(null);
                if (fileRef.current) {
                  fileRef.current.value = '';
                }
              }}
            >
              Clear
            </Button>
          </div>
        ) : (
          <Field label="Paste comments" htmlFor="feedback-text">
            <Textarea
              id="feedback-text"
              rows={7}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={'One comment per line, or separate longer ones with a blank line.'}
            />
          </Field>
        )}
        <p className="text-xs text-fg-3">
          {items.length > 0
            ? `${items.length} ${items.length === 1 ? 'comment' : 'comments'} ready. Repeats are skipped.`
            : 'Roblox has no API for in-game feedback yet, so copy it from the Creator Hub or upload an export.'}
        </p>
        <input
          ref={fileRef}
          id="feedback-file"
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="sr-only"
          onChange={(event) => void onFile(event)}
        />
        <FormError
          message={
            fileError ?? (upload.error instanceof ApiError ? upload.error.body.message : null)
          }
        />
        {result ? (
          <p role="status" className="text-xs text-ok">
            Added {result.added}.{' '}
            {result.duplicates > 0 ? `${result.duplicates} were already here.` : ''}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={upload.isPending || items.length === 0}>
            {upload.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <MessageSquarePlus aria-hidden />
            )}
            Add
          </Button>
          <Button type="button" onClick={() => fileRef.current?.click()}>
            <FileUp aria-hidden />
            Upload CSV or text
          </Button>
        </div>
      </form>
    </Panel>
  );
}
