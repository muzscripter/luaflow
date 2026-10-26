'use client';

import { ArrowUp, CalendarCheck, Loader2, ShieldAlert, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Suggestion, Suggestions } from '@/components/ai/suggestion';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { useAgentMutations } from '@/lib/agents';
import { ApiError } from '@/lib/api';
import { useProjects } from '@/lib/queries';

const QUESTIONS = [
  { icon: Sparkles, text: 'What needs my attention today?' },
  { icon: CalendarCheck, text: 'Are we ready to ship the next release?' },
  { icon: ShieldAlert, text: 'Which Guardian findings still have no task?' },
];

/** One question, answered by a run that may read everything and propose nothing. */
export function AskStudio({
  onStarted,
  demo,
  model,
}: {
  onStarted: (runId: string) => void;
  demo: boolean;
  model: string | null;
}) {
  const { org, csrfToken } = useOrg();
  const projects = useProjects(org.id);
  const { ask } = useAgentMutations(org.id, csrfToken);
  const [question, setQuestion] = useState('');
  const [projectId, setProjectId] = useState('');

  function start(text: string) {
    ask.mutate(
      { question: text, ...(projectId ? { projectId } : {}) },
      {
        onSuccess: ({ run }) => {
          setQuestion('');
          onStarted(run.id);
        },
      },
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question.trim().length >= 3) start(question.trim());
  }

  return (
    <Panel
      title="Ask your studio"
      description="Answered by reading your tasks, releases and findings, with every read listed."
      actions={demo ? <DemoDataBadge label="Demo answers" /> : null}
    >
      <form
        onSubmit={onSubmit}
        className="rounded-xl bg-bg-subtle hairline transition-shadow focus-within:shadow-[0_0_0_1px_var(--color-accent)]"
      >
        <label htmlFor="ask-studio" className="sr-only">
          Your question
        </label>
        <textarea
          id="ask-studio"
          value={question}
          maxLength={1000}
          rows={2}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Ask anything about what the studio is working on…"
          className="block w-full resize-none bg-transparent px-3.5 pt-3 text-sm text-fg placeholder:text-fg-3 focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-1 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <Select
              aria-label="Experience"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              className="w-44 [&>select]:h-8 [&>select]:text-xs"
            >
              <option value="">Whole studio</option>
              {(projects.data ?? [])
                .filter((project) => project.status === 'ACTIVE')
                .map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
            </Select>
            <span className="truncate font-mono text-2xs text-fg-3">
              {model ? `Answers by ${model}` : null}
            </span>
          </div>
          <Button
            type="submit"
            size="sm"
            aria-label="Ask"
            disabled={ask.isPending || question.trim().length < 3}
          >
            {ask.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <ArrowUp aria-hidden />
            )}
            Ask
          </Button>
        </div>
      </form>
      <Suggestions className="mt-3">
        {QUESTIONS.map(({ icon, text }) => (
          <Suggestion key={text} icon={icon} disabled={ask.isPending} onClick={() => start(text)}>
            {text}
          </Suggestion>
        ))}
      </Suggestions>
      <FormError message={ask.error instanceof ApiError ? ask.error.body.message : null} />
    </Panel>
  );
}
