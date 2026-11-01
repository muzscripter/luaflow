'use client';

import { AccessState } from '@/components/app/access-state';
import type { AuditReportDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp, FolderUp, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { ApiError, apiUpload } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useHostedAiBlocked } from '@/lib/ai-access';
import { keys, useAiReviewUsage } from '@/lib/queries';
import {
  prepareFile,
  prepareFolder,
  UploadPreparationError,
  uploadPath,
  type PreparedUpload,
} from '@/lib/upload';
import { useOrg } from './org-context';
import { errorMessage } from '@/lib/api-errors';

type State =
  | { kind: 'idle' }
  | { kind: 'working'; label: string }
  | { kind: 'error'; title: string; message: string; requestId?: string | undefined };

export function UploadAudit({
  projectId,
  compact = false,
}: {
  projectId: string;
  compact?: boolean;
}) {
  const { org, csrfToken, can, href } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [dragging, setDragging] = useState(false);
  const canReview = can('audit.ai_review');
  const usage = useAiReviewUsage(org.id, canReview);
  const left = usage.data ? Math.max(0, usage.data.limit - usage.data.used) : 0;
  const freeLeft = usage.data?.freeAudit.remaining ?? 0;
  const hostedAiBlocked = useHostedAiBlocked(org.id);
  const offerReview =
    canReview &&
    !hostedAiBlocked &&
    usage.data?.available === true &&
    (left > 0 || freeLeft > 0);
  const [aiReview, setAiReview] = useState(false);
  // Sending code to the AI provider is opt-in; the choice is remembered on this browser.
  useEffect(() => {
    try {
      setAiReview(localStorage.getItem('luaflow.aiReview') === '1');
    } catch {
      // Storage blocked: stay off.
    }
  }, []);
  function chooseReview(value: boolean) {
    setAiReview(value);
    try {
      localStorage.setItem('luaflow.aiReview', value ? '1' : '0');
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
  }

  if (!can('audit.run')) {
    return <AccessState reason="role" action="run code reviews" />;
  }

  async function send(prepare: () => Promise<PreparedUpload> | PreparedUpload) {
    setState({ kind: 'working', label: 'Reading files…' });
    let upload: PreparedUpload;
    try {
      upload = await prepare();
    } catch (error) {
      setState({
        kind: 'error',
        title: 'This upload can’t be reviewed',
        message:
          error instanceof UploadPreparationError ? error.message : 'The files could not be read.',
      });
      return;
    }
    setState({ kind: 'working', label: `Reviewing ${upload.summary}…` });
    try {
      const report = await apiUpload<AuditReportDto>(
        uploadPath(org.id, projectId, upload, { aiReview: offerReview && aiReview }),
        upload.body,
        csrfToken,
      );
      queryClient.setQueryData(keys.report(org.id, projectId, report.run.id), report);
      await queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
      router.push(href(`/experiences/${projectId}/audits/${report.run.id}`));
    } catch (error) {
      setState({
        kind: 'error',
        title: 'The code review didn’t complete',
        message: errorMessage(error),
        requestId: error instanceof ApiError ? error.body.requestId : undefined,
      });
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const item = event.dataTransfer.items[0];
    const entry = item?.webkitGetAsEntry?.();
    if (entry?.isDirectory) {
      setState({
        kind: 'error',
        title: 'Use “Choose folder” for folders',
        message: 'Browsers only let shipLua read a folder you pick with the folder button.',
      });
      return;
    }
    const file = event.dataTransfer.files[0];
    if (file) {
      void send(() => prepareFile(file));
    }
  }

  const working = state.kind === 'working';

  return (
    <div className="space-y-3">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'relative flex flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-bg-subtle text-center transition-colors',
          compact ? 'px-4 py-6' : 'px-6 py-12',
          dragging && 'border-fg-3 bg-surface',
        )}
      >
        {working ? (
          <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
            <Loader2 className="size-5 animate-spin text-fg-2" aria-hidden />
            <p className="text-sm text-fg">{state.label}</p>
            <p className="text-xs text-fg-3">Large places can take a few seconds.</p>
          </div>
        ) : (
          <>
            <div className="flex size-10 items-center justify-center rounded-lg bg-surface-2 hairline">
              <FileUp className="size-4.5 text-fg-2" aria-hidden />
            </div>
            <p className="mt-4 text-sm font-medium text-fg">Drop a .rbxlx or .rbxmx file here</p>
            <p className="mt-1 text-xs text-fg-3">
              Or a Rojo / Luau source folder. Up to 50 MB. Analyzed in memory, not stored.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => fileInput.current?.click()}>
                <FileUp aria-hidden />
                Choose file
              </Button>
              <Button variant="outline" onClick={() => folderInput.current?.click()}>
                <FolderUp aria-hidden />
                Choose folder
              </Button>
            </div>
          </>
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".rbxlx,.rbxmx,.rbxl,.rbxm"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void send(() => prepareFile(file));
            }
          }}
        />
        <input
          ref={folderInput}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          // Non-standard but supported by every current browser engine.
          {...{ webkitdirectory: '', directory: '' }}
          multiple
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length > 0) {
              void send(() => prepareFolder(files));
            }
          }}
        />
      </div>
      {offerReview ? (
        <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-surface px-4 py-3 hairline">
          <input
            type="checkbox"
            checked={aiReview}
            disabled={working}
            onChange={(event) => chooseReview(event.target.checked)}
            className="mt-0.5 size-4 accent-[var(--color-accent)]"
          />
          <span className="min-w-0">
            <span className="block text-sm text-fg">Also have AI review the riskiest scripts</span>
            <span className="mt-0.5 block text-xs text-fg-3">
              Server scripts that handle remotes, saves, purchases or per-frame work are sent to
              Claude with secrets masked, kept encrypted until the review ends, then erased.{' '}
              {freeLeft > 0
                ? `${freeLeft} free AI review${freeLeft === 1 ? '' : 's'} left on this studio.`
                : null}{' '}
              {left} of {usage.data?.limit} monthly reviews left.
            </span>
          </span>
        </label>
      ) : null}
      {canReview && hostedAiBlocked && usage.data?.available === true ? (
        <p className="text-xs text-fg-3">
          Script checks run on every plan. AI review of the riskiest scripts uses shipLua-hosted AI,
          which comes with Pro and up.
        </p>
      ) : null}
      {state.kind === 'error' ? (
        <ErrorState title={state.title} requestId={state.requestId}>
          {state.message}
        </ErrorState>
      ) : null}
    </div>
  );
}
