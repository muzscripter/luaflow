'use client';

import { DOC_KINDS, type DocKind, type GenerateDocRequest } from '@luaflow/contracts';
import { Loader2, Sparkles, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { useWorkLookups } from '@/components/work/task-parts';
import { useActiveProject } from '@/lib/active-project';
import { ApiError } from '@/lib/api';
import { DOC_KIND_LABEL, useGenerateDoc } from '@/lib/docs';

/**
 * "Write with AI": a short prompt and optional notes become a doc in the Library. The assistant
 * writes it in a conversation, so the member sees it being written, gets a card that opens the
 * doc, and can ask for changes in the same thread.
 */
export function WriteDocDialog({
  trigger,
  defaults,
}: {
  trigger?: ReactNode;
  /** Prefilled from the page it opens on, e.g. an update or a LiveOps event. */
  defaults?: Partial<Pick<GenerateDocRequest, 'kind' | 'projectId' | 'releaseId' | 'eventId'>> & {
    prompt?: string;
  };
}) {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const lookups = useWorkLookups();
  const active = useActiveProject(org.id);
  const generate = useGenerateDoc(org.id, csrfToken);
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState(defaults?.prompt ?? '');
  const [summary, setSummary] = useState('');
  const [kind, setKind] = useState<DocKind>(defaults?.kind ?? 'SPEC');
  const [projectId, setProjectId] = useState(defaults?.projectId ?? active.project?.id ?? '');
  const [releaseId, setReleaseId] = useState(defaults?.releaseId ?? '');
  if (!can('project.notes') || !can('agent.run.create')) return null;
  const releases = lookups.releases.filter(
    (r) => r.status === 'PLANNED' || r.status === 'IN_PROGRESS' || r.id === releaseId,
  );
  const error =
    generate.error instanceof ApiError
      ? generate.error.body.message
      : generate.error
        ? 'That did not start. Try again.'
        : null;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) generate.reset();
      }}
    >
      <Dialog.Trigger asChild>
        {trigger ?? (
          <Button variant="brand" size="sm">
            <Sparkles aria-hidden />
            Write with AI
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-fade-up" />
        <Dialog.Content className="fixed top-[10vh] left-1/2 z-50 max-h-[80vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-y-auto rounded-xl bg-surface p-4 shadow-pop data-[state=open]:animate-fade-up">
          <div className="mb-1 flex items-center gap-2">
            <Dialog.Title className="flex-1 text-sm font-medium text-fg">
              Write a doc with AI
            </Dialog.Title>
            <Dialog.Close className="rounded-md p-1 text-fg-3 hover:text-fg">
              <X aria-hidden className="size-4" />
              <span className="sr-only">Close</span>
            </Dialog.Close>
          </div>
          <Dialog.Description className="mb-4 text-xs text-fg-3">
            ShipLua writes it from your studio&rsquo;s tasks, updates and numbers, saves it to the
            Library and opens the conversation, where you can ask for changes.
          </Dialog.Description>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              generate.mutate(
                {
                  prompt: prompt.trim(),
                  kind,
                  ...(summary.trim() ? { summary: summary.trim() } : {}),
                  ...(projectId ? { projectId } : {}),
                  ...(releaseId ? { releaseId } : {}),
                  ...(defaults?.eventId ? { eventId: defaults.eventId } : {}),
                },
                {
                  onSuccess: ({ conversationId }) => {
                    setOpen(false);
                    toast({
                      title: 'Writing your doc',
                      description:
                        'Queued for a worker, then runs with live steps — no fake progress. It appears in the Library when the answer finishes.',
                    });
                    router.push(href(`/ai?c=${conversationId}`));
                  },
                },
              );
            }}
          >
            <Field label="What should it cover?" htmlFor="write-doc-prompt">
              <Textarea
                id="write-doc-prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                maxLength={1000}
                required
                minLength={3}
                autoFocus
                placeholder="An update spec for the Halloween update: new map, a pumpkin pet, codes"
                className="min-h-20 font-sans text-sm"
              />
            </Field>
            <Field
              label="Notes to build on"
              htmlFor="write-doc-summary"
              hint="Optional. Decisions already made, what to leave out, who it is for."
            >
              <Textarea
                id="write-doc-summary"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                maxLength={3000}
                className="min-h-16 font-sans text-sm"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Type" htmlFor="write-doc-kind">
                <Select
                  id="write-doc-kind"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as DocKind)}
                >
                  {DOC_KINDS.map((value) => (
                    <option key={value} value={value}>
                      {DOC_KIND_LABEL[value]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Experience" htmlFor="write-doc-project">
                <Select
                  id="write-doc-project"
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                >
                  <option value="">Whole studio</option>
                  {lookups.projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Update" htmlFor="write-doc-release">
                <Select
                  id="write-doc-release"
                  value={releaseId}
                  onChange={(event) => setReleaseId(event.target.value)}
                >
                  <option value="">None</option>
                  {releases.map((release) => (
                    <option key={release.id} value={release.id}>
                      {release.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <FormError message={error} />
            <div className="flex justify-end gap-2 pt-1">
              <Dialog.Close asChild>
                <Button type="button" variant="ghost" size="sm">
                  Cancel
                </Button>
              </Dialog.Close>
              <Button
                type="submit"
                variant="brand"
                size="sm"
                disabled={generate.isPending || prompt.trim().length < 3}
              >
                {generate.isPending ? (
                  <Loader2 aria-hidden className="animate-spin" />
                ) : (
                  <Sparkles aria-hidden />
                )}
                Write it
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
