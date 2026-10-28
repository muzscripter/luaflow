'use client';

import type { PlanSettingsDto } from '@luaflow/contracts';
import type { ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { LoadingState } from '@/components/states';
import { Panel } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { usePlanSettings, useSavePlanSettings } from '@/lib/plan-settings';

function Toggle({
  checked,
  disabled,
  onChange,
  label,
  detail,
  compact,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  detail: ReactNode;
  compact?: boolean;
}) {
  return (
    <label
      className={cn(
        'flex items-start gap-3 rounded-md hairline',
        compact ? 'px-3 py-2' : 'px-3 py-2.5',
        disabled ? 'opacity-60' : 'cursor-pointer hover:bg-surface-2',
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 accent-[var(--color-accent)]"
      />
      <span className="min-w-0">
        <span className="block text-sm text-fg">{label}</span>
        <span className="block text-xs text-fg-3">{detail}</span>
      </span>
    </label>
  );
}

/** Saves one change at a time and shows the pending value while it saves. */
function usePlanSettingsState() {
  const { org, csrfToken, can } = useOrg();
  const settings = usePlanSettings(org.id);
  const save = useSavePlanSettings(org.id, csrfToken);
  const current = save.isPending ? save.variables : settings.data;
  const set = (patch: Partial<PlanSettingsDto>) => {
    if (current) save.mutate({ ...current, ...patch });
  };
  return { current, set, busy: save.isPending, failed: save.isError, mayAccept: can('task.write') };
}

const AUTO_DETAIL =
  'Plans the AI drafts in your own conversations are accepted right away with your role: tasks, docs and assignees as suggested. Anything your role can’t accept stays a draft.';

/** "Always allow" for AI plans, as one line on a plan card. */
export function AlwaysAllowPlans() {
  const { current, set, busy, failed, mayAccept } = usePlanSettingsState();
  if (!mayAccept || !current) return null;
  return (
    <div className="mt-2">
      <Toggle
        compact
        checked={current.autoAccept}
        disabled={busy}
        onChange={(autoAccept) => set({ autoAccept })}
        label="Always allow plans from my chats"
        detail={AUTO_DETAIL}
      />
      {failed ? <FormError message="The setting was not saved. Try again." /> : null}
    </div>
  );
}

/** Settings, AI: how the AI plans updates and events for this member. */
export function PlanSettingsPanel() {
  const { current, set, busy, failed, mayAccept } = usePlanSettingsState();
  return (
    <Panel
      title="Planning"
      description="When the AI plans an update or event it can write the spec and suggest who does each task. You still accept, edit or skip every part."
    >
      {!current ? (
        <LoadingState />
      ) : (
        <div className="space-y-2">
          <Toggle
            checked={current.docs}
            disabled={busy}
            onChange={(docs) => set({ docs })}
            label="Write docs with plans"
            detail="Plans come with an update spec or event plan you can keep in the Library."
          />
          <Toggle
            checked={current.assign === 'SUGGEST'}
            disabled={busy}
            onChange={(on) => set({ assign: on ? 'SUGGEST' : 'NONE' })}
            label="Suggest who does each task"
            detail="Off: plans leave every task unassigned."
          />
          <Toggle
            checked={current.autoAccept}
            disabled={busy || !mayAccept}
            onChange={(autoAccept) => set({ autoAccept })}
            label="Always allow plans from my chats"
            detail={mayAccept ? AUTO_DETAIL : 'Your role can’t create tasks, so plans stay drafts.'}
          />
          {failed ? <FormError message="The setting was not saved. Try again." /> : null}
        </div>
      )}
    </Panel>
  );
}
