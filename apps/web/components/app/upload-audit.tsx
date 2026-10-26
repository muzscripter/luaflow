'use client';

import type { AuditReportDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp, FolderUp, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type DragEvent } from 'react';
import { ErrorState, PermissionDeniedState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { ApiError, apiUpload } from '@/lib/api';
import { cn } from '@/lib/cn';
import { keys } from '@/lib/queries';
import {
  prepareFile,
  prepareFolder,
  UploadPreparationError,
  uploadPath,
  type PreparedUpload,
} from '@/lib/upload';
import { useOrg } from './org-context';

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

  if (!can('audit.run')) {
    return <PermissionDeniedState action="run audits" />;
  }

  async function send(prepare: () => Promise<PreparedUpload> | PreparedUpload) {
    setState({ kind: 'working', label: 'Reading files…' });
    let upload: PreparedUpload;
    try {
      upload = await prepare();
    } catch (error) {
      setState({
        kind: 'error',
        title: 'This upload can’t be audited',
        message:
          error instanceof UploadPreparationError ? error.message : 'The files could not be read.',
      });
      return;
    }
    setState({ kind: 'working', label: `Auditing ${upload.summary}…` });
    try {
      const report = await apiUpload<AuditReportDto>(
        uploadPath(org.id, projectId, upload),
        upload.body,
        csrfToken,
      );
      queryClient.setQueryData(keys.report(org.id, projectId, report.run.id), report);
      await queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
      router.push(href(`/experiences/${projectId}/audits/${report.run.id}`));
    } catch (error) {
      setState({
        kind: 'error',
        title: 'The audit didn’t complete',
        message: error instanceof ApiError ? error.body.message : 'Something went wrong.',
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
        message: 'Browsers only let LuaFlow read a folder you pick with the folder button.',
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
          dragging && 'border-signal bg-signal/[0.04]',
        )}
      >
        {working ? (
          <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
            <Loader2 className="size-5 animate-spin text-signal" aria-hidden />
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
      {state.kind === 'error' ? (
        <ErrorState title={state.title} requestId={state.requestId}>
          {state.message}
        </ErrorState>
      ) : null}
    </div>
  );
}
