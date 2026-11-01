'use client';

import { Check } from 'lucide-react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { ModelPlanNotice } from '@/components/ai/model-plan-notice';
import { DemoDataBadge, LoadingState } from '@/components/states';
import { Panel } from '@/components/ui/misc';
import { useHostedAiBlocked } from '@/lib/ai-access';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatTokens, useAiModels } from '@/lib/conversations';
import { usePreferences, useUpdatePreferences } from '@/lib/library';

/**
 * The model a member's new conversations start with. Only models this server is configured with
 * are offered; a conversation can still switch model on its own.
 */
export function AiDefaults() {
  const { org, csrfToken } = useOrg();
  const models = useAiModels(org.id);
  const hostedAiBlocked = useHostedAiBlocked(org.id);
  const preferences = usePreferences(org.id);
  const update = useUpdatePreferences(org.id, csrfToken);
  const picked = update.isPending
    ? (update.variables.defaultModel ?? null)
    : (preferences.data?.defaultModel ?? null);
  const serverDefault = models.data?.serverDefaultModel ?? null;
  const options = models.data?.models ?? [];

  return (
    <Panel
      title="Default model"
      description="New conversations start with this model. You can still switch inside a conversation."
      actions={models.data?.provider === 'mock' ? <DemoDataBadge label="Demo answers" /> : null}
    >
      {!models.data || !preferences.data ? (
        <LoadingState />
      ) : models.data.provider === 'off' ? (
        <p className="text-sm text-fg-2">
          AI is not set up on this server yet, so there is no model to pick.
        </p>
      ) : hostedAiBlocked ? (
        <p className="text-sm text-fg-2">{hostedAiBlocked}</p>
      ) : (
        <div className="space-y-3">
          <ModelPlanNotice orgId={org.id} />
          <div role="radiogroup" aria-label="Default model" className="grid gap-2 sm:grid-cols-2">
            <ModelChoice
              label="Server default"
              detail={
                options.find((model) => model.id === serverDefault)?.label
                  ? `Whatever shipLua is set to, now ${options.find((model) => model.id === serverDefault)?.label}.`
                  : 'Whatever shipLua is set to.'
              }
              selected={picked === null}
              disabled={update.isPending}
              onSelect={() => update.mutate({ defaultModel: null })}
            />
            {options.map((model) => (
              <ModelChoice
                key={model.id}
                label={model.label}
                detail={[
                  ...model.strengths,
                  model.contextWindow ? `${formatTokens(model.contextWindow)} context` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                selected={picked === model.id}
                disabled={update.isPending}
                onSelect={() => update.mutate({ defaultModel: model.id })}
              />
            ))}
          </div>
          <FormError
            message={
              update.error
                ? update.error instanceof ApiError
                  ? update.error.message
                  : 'Your change was not saved. Try again.'
                : null
            }
          />
        </div>
      )}
    </Panel>
  );
}

function ModelChoice({
  label,
  mono,
  detail,
  selected,
  disabled,
  onSelect,
}: {
  label: string;
  mono?: string;
  detail: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex items-start gap-3 rounded-md bg-bg-subtle p-3 text-left hairline transition-colors hover:bg-surface-2 disabled:opacity-60',
        selected && 'bg-surface-2 shadow-[inset_0_0_0_1px_var(--color-brand)]',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full hairline',
          selected && 'bg-brand text-white',
        )}
        aria-hidden
      >
        {selected ? <Check className="size-3" /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-fg">
          {label}
          {mono ? <span className="ml-2 font-mono text-2xs text-fg-3">{mono}</span> : null}
        </span>
        <span className="mt-0.5 block text-xs text-fg-3">{detail}</span>
      </span>
    </button>
  );
}
