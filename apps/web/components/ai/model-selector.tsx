'use client';

import { HOSTED_TIER_NAMES, type AiModelOptionDto } from '@luaflow/contracts';
import { Check, ChevronDown } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { cn } from '@/lib/cn';
import { formatTokens } from '@/lib/conversations';

/*
 * Pick the model for a conversation. After the Model Selector pattern in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens. It lists only the models this
 * server is configured with, grouped by provider; the API refuses anything else.
 */

const PROVIDER_LABEL: Record<AiModelOptionDto['provider'], string> = {
  anthropic: 'Anthropic',
  mock: 'Demo',
};

const TIER: Record<AiModelOptionDto['tier'], { label: string; tone: string }> = {
  deep: { label: 'Most capable', tone: 'bg-brand' },
  balanced: { label: 'Balanced', tone: 'bg-accent' },
  fast: { label: 'Fastest', tone: 'bg-ok' },
  demo: { label: 'Demo answers', tone: 'bg-fg-3' },
};

/** "shipLua Lite · Claude Haiku 5.5" for hosted models; the model alone for demo output. */
export function modelTitle(model: AiModelOptionDto): string {
  return model.provider === 'mock' || !model.hostedTier
    ? model.label
    : `${HOSTED_TIER_NAMES[model.hostedTier]} · ${model.label}`;
}

export function ModelSelector({
  models,
  value,
  onChange,
  disabled,
  className,
}: {
  models: AiModelOptionDto[];
  /** The picked model id, or null for the server default. */
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const fallback = models.find((model) => model.isDefault) ?? models[0];
  const current = models.find((model) => model.id === value) ?? fallback;
  if (!current) return null;
  const only = models.length < 2;
  const providers = [...new Set(models.map((model) => model.provider))];
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={disabled || only}
        aria-label={`Model: ${current.label}, ${PROVIDER_LABEL[current.provider]}`}
        title={only ? `${current.label}, the only model on this server` : undefined}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg disabled:hover:bg-transparent',
          only && 'cursor-default',
          className,
        )}
      >
        <span
          aria-hidden
          className={cn('size-1.5 shrink-0 rounded-full', TIER[current.tier].tone)}
        />
        <span className="truncate">{modelTitle(current)}</span>
        {only ? null : <ChevronDown aria-hidden className="size-3 text-fg-3" />}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-50 w-80 rounded-lg bg-surface-2 p-1 shadow-pop data-[state=open]:animate-fade-up"
        >
          {providers.map((provider) => (
            <DropdownMenu.Group key={provider}>
              <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-2xs font-medium text-fg-3">
                {PROVIDER_LABEL[provider]}
              </DropdownMenu.Label>
              {models
                .filter((model) => model.provider === provider)
                .map((model) => (
                  <DropdownMenu.Item
                    key={model.id}
                    onSelect={() => onChange(model.isDefault ? null : model.id)}
                    className="flex cursor-default items-start gap-2.5 rounded-md px-2 py-2 outline-none data-[highlighted]:bg-surface-3"
                  >
                    <span
                      aria-hidden
                      className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', TIER[model.tier].tone)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2 text-sm text-fg">
                        {modelTitle(model)}
                        {model.isDefault ? (
                          <span className="text-2xs text-fg-3">Default</span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-2xs text-fg-3">
                        {TIER[model.tier].label}
                        {model.contextWindow
                          ? `, ${formatTokens(model.contextWindow)} token context`
                          : ''}
                      </span>
                      {model.strengths.length > 0 ? (
                        <span className="mt-0.5 block text-2xs text-fg-2">
                          {model.strengths.join('. ')}.
                        </span>
                      ) : null}
                    </span>
                    {model.id === current.id ? (
                      <Check aria-label="Selected" className="mt-1 size-3.5 text-fg-2" />
                    ) : (
                      <span className="size-3.5" aria-hidden />
                    )}
                  </DropdownMenu.Item>
                ))}
            </DropdownMenu.Group>
          ))}
          <p className="mt-1 border-t border-line px-2 pt-2 pb-1.5 text-2xs text-fg-4">
            Only models this server is set up for are listed.
          </p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
