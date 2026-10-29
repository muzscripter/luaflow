'use client';

import { Monitor, Moon, Palette, Sun } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { useTheme, type ThemeChoice } from '@/lib/theme';
import { menuContent, menuItem } from './sidebar';

const CHOICES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'classic', label: 'Classic blue', icon: Palette },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** Light, classic blue, dark or follow the computer: small buttons, for menus and Settings. */
export function ThemeSwitch({ className }: { className?: string }) {
  const { choice, setChoice } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={cn('inline-flex rounded-md bg-surface-2 p-0.5 hairline', className)}
    >
      {CHOICES.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={choice === value}
          onClick={() => setChoice(value)}
          className={cn(
            'flex h-6 items-center gap-1.5 rounded-[5px] px-2 text-xs text-fg-3 transition-colors hover:text-fg focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-none',
            choice === value && 'bg-surface text-fg shadow-panel hairline',
          )}
        >
          <Icon aria-hidden className="size-3.5" />
          {label}
        </button>
      ))}
    </div>
  );
}

/** The same choice inside a Radix dropdown, as radio items. */
export function ThemeMenuItems({ itemClassName }: { itemClassName: string }) {
  const { choice, setChoice } = useTheme();
  return (
    <DropdownMenu.RadioGroup value={choice} onValueChange={(v) => setChoice(v as ThemeChoice)}>
      <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-2xs text-fg-3">Theme</DropdownMenu.Label>
      {CHOICES.map(({ value, label, icon: Icon }) => (
        <DropdownMenu.RadioItem key={value} value={value} className={itemClassName}>
          <Icon aria-hidden className="size-3.5" />
          <span className="flex-1">{label}</span>
          <DropdownMenu.ItemIndicator>
            <span aria-hidden className="size-1.5 rounded-full bg-accent" />
          </DropdownMenu.ItemIndicator>
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
}

/** The label of a choice, for tooltips. */
export function themeLabel(choice: ThemeChoice): string {
  return CHOICES.find((c) => c.value === choice)?.label ?? 'Dark';
}

/** The top-bar button: shows the active theme and opens the theme menu. */
export function ThemeToggleButton(props: ComponentProps<'button'>) {
  const { choice } = useTheme();
  const Icon = CHOICES.find((c) => c.value === choice)?.icon ?? Moon;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        {/* Spread first: a tooltip trigger passes its handlers and ref through here. */}
        <button {...props} type="button" aria-label={`Theme: ${themeLabel(choice)}`}>
          <Icon aria-hidden className="size-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
          <ThemeMenuItems itemClassName={menuItem} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
