import { AlertTriangle, Info, type LucideIcon } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Inline callout (shadcn Alert pattern). Use for warnings and notes — not marketing badges.
 */
export const alertVariants = cva('relative flex gap-3 rounded-lg p-4 text-sm leading-6', {
  variants: {
    variant: {
      default: 'bg-surface text-fg-2 hairline',
      // Theme surface + warn icon/title — avoids a loud gold/brown fill box.
      warning: 'bg-surface-2 text-fg-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
      info: 'bg-surface-2 text-fg-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
    },
  },
  defaultVariants: { variant: 'default' },
});

const ICONS: Record<NonNullable<VariantProps<typeof alertVariants>['variant']>, LucideIcon> = {
  default: Info,
  warning: AlertTriangle,
  info: Info,
};

export interface AlertProps
  extends HTMLAttributes<HTMLElement>, VariantProps<typeof alertVariants> {
  title?: string;
  children: ReactNode;
}

export function Alert({ className, variant = 'default', title, children, ...props }: AlertProps) {
  const Icon = ICONS[variant ?? 'default'];
  return (
    <aside
      role={variant === 'warning' ? 'alert' : 'note'}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon
        className={cn(
          'mt-0.5 size-4 shrink-0',
          variant === 'warning' ? 'text-status-warn' : 'text-fg-3',
        )}
        aria-hidden
      />
      <div className="min-w-0 [&_p]:my-0">
        {title ? (
          // A div, not a p: prose wrappers add margins to every p, which pushed the title below
          // the icon.
          <div
            className={cn('font-medium', variant === 'warning' ? 'text-status-warn' : 'text-fg')}
          >
            {title}
          </div>
        ) : null}
        <div className={cn(title && 'mt-1')}>{children}</div>
      </div>
    </aside>
  );
}
