'use client';

import type { AiModelOptionDto } from '@luaflow/contracts';
import { Check, ChevronDown } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { cn } from '@/lib/cn';
import { formatTokens } from '@/lib/conversations';

/*
 * Pick the model for a conversation. After the Model Selector pattern in Vercel's AI Elements
 * (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens. It lists only the models this
 * server is configured with; the API refuses anything else.
 */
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
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={disabled || only}
        aria-label={`Model: ${current.label}`}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg disabled:hover:bg-transparent',
          only && 'cursor-default',
          className,
        )}
      >
        <span className="truncate">{current.label}</span>
        {only ? null : <ChevronDown aria-hidden className="size-3 text-fg-3" />}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-50 w-72 rounded-md bg-surface-2 p-1 shadow-[0_12px_32px_rgb(0_0_0/0.5)] hairline data-[state=open]:animate-fade-up"
        >
          <DropdownMenu.Label className="px-2 py-1.5 text-2xs font-medium text-fg-3">
            Models on this server
          </DropdownMenu.Label>
          {models.map((model) => (
            <DropdownMenu.Item
              key={model.id}
              onSelect={() => onChange(model.isDefault ? null : model.id)}
              className="flex cursor-default items-start gap-2 rounded-sm px-2 py-1.5 outline-none data-[highlighted]:bg-surface-3"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2 text-sm text-fg">
                  {model.label}
                  {model.isDefault ? <span className="text-2xs text-fg-3">Default</span> : null}
                </span>
                <span className="block text-2xs text-fg-3">
                  {model.strengths.join('. ')}
                  {model.contextWindow
                    ? `. ${formatTokens(model.contextWindow)} token context`
                    : ''}
                </span>
              </span>
              {model.id === current.id ? (
                <Check aria-label="Selected" className="mt-1 size-3.5 text-fg-2" />
              ) : (
                <span className="size-3.5" aria-hidden />
              )}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
