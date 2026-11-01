'use client';

import {
  AGENT_READ_TOOLS,
  AGENT_READ_TOOL_NAMES,
  type AgentKindDto,
  type AgentReadTool,
} from '@luaflow/contracts';
import { useState, type FormEvent } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DialogFooter, DialogShell } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useToast } from '@/components/ui/toaster';
import { useAgentTeamMutations } from '@/lib/agent-team';

/** Name, kind, role and what it may read. Model and schedule come later (rev 7, steps 3–4). */
export function NewAgentDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (agentId: string) => void;
}) {
  const { org, csrfToken } = useOrg();
  const toast = useToast();
  const { create } = useAgentTeamMutations(org.id, csrfToken);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AgentKindDto>('SPECIALIST');
  const [role, setRole] = useState('');
  const [instructions, setInstructions] = useState('');
  const [reads, setReads] = useState<AgentReadTool[]>([...AGENT_READ_TOOL_NAMES]);
  const [error, setError] = useState<string>();

  function reset() {
    setName('');
    setKind('SPECIALIST');
    setRole('');
    setInstructions('');
    setReads([...AGENT_READ_TOOL_NAMES]);
    setError(undefined);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Name the Agent');
      return;
    }
    if (reads.length === 0) {
      toast.error('Pick at least one thing it may read.');
      return;
    }
    create.mutate(
      { name: name.trim(), kind, role: role.trim(), instructions: instructions.trim(), reads },
      {
        onSuccess: ({ id }) => {
          toast.success(`${name.trim()} is on the team`);
          reset();
          onOpenChange(false);
          onCreated(id);
        },
        onError: (failure) => toast.fromError(failure, 'Could not create the Agent.'),
      },
    );
  }

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
      title="New Agent"
      description="Name it after its job. You can rename it any time."
      size="md"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" htmlFor="agent-name" required error={error}>
          <Input
            id="agent-name"
            value={name}
            maxLength={100}
            placeholder="Retention Agent"
            onChange={(event) => {
              setName(event.target.value);
              setError(undefined);
            }}
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-fg">Kind</span>
          <SegmentedTabs
            label="Kind"
            tabs={[
              { value: 'SPECIALIST', label: 'Agent' },
              { value: 'COORDINATOR', label: 'Coordinator' },
            ]}
            value={kind}
            onChange={setKind}
          />
          <p className="text-xs text-fg-3">
            {kind === 'COORDINATOR'
              ? 'Coordinators are pinned at the top. They plan goals and message other Agents.'
              : 'Agents do one kind of work and answer coordinators and you.'}
          </p>
        </div>
        <Field label="Role" htmlFor="agent-role" hint="One line, shown under its name.">
          <Input
            id="agent-role"
            value={role}
            maxLength={200}
            placeholder="Finds why new players leave"
            onChange={(event) => setRole(event.target.value)}
          />
        </Field>
        <Field
          label="Instructions"
          htmlFor="agent-instructions"
          hint="Optional. How it should work."
        >
          <Textarea
            id="agent-instructions"
            value={instructions}
            maxLength={2000}
            rows={3}
            onChange={(event) => setInstructions(event.target.value)}
          />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium text-fg">What it may read</legend>
          <p className="mb-2 text-xs text-fg-3">
            Read-only. Changes it suggests still wait for a person in Approvals.
          </p>
          <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto rounded-md p-2 hairline sm:grid-cols-2">
            {AGENT_READ_TOOLS.map((tool) => (
              <label key={tool.name} className="flex items-center gap-2 text-xs text-fg-2">
                <input
                  type="checkbox"
                  checked={reads.includes(tool.name)}
                  onChange={(event) =>
                    setReads((current) =>
                      event.target.checked
                        ? [...current, tool.name]
                        : current.filter((item) => item !== tool.name),
                    )
                  }
                />
                {tool.label}
              </label>
            ))}
          </div>
        </fieldset>
        <DialogFooter submitLabel="Create Agent" pending={create.isPending} />
      </form>
    </DialogShell>
  );
}
