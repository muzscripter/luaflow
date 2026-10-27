import type { TaskPriorityDto, TaskStatusDto } from '@luaflow/contracts';
import { cn } from '@/lib/cn';
import { PRIORITY_LABEL, STATUS_LABEL } from '@/lib/work';

/**
 * Task state drawn as how full a circle is, so it reads without colour. Only done (green) and
 * in progress (accent) carry a tint.
 */
export function StatusIcon({
  status,
  className,
  title,
}: {
  status: TaskStatusDto;
  className?: string;
  title?: boolean;
}) {
  const label = STATUS_LABEL[status];
  const common = {
    viewBox: '0 0 14 14',
    className: cn('size-3.5 shrink-0', className),
    role: title ? 'img' : undefined,
    'aria-label': title ? label : undefined,
    'aria-hidden': title ? undefined : true,
  } as const;
  switch (status) {
    case 'BACKLOG':
      return (
        <svg {...common} className={cn(common.className, 'text-fg-3')}>
          <circle
            cx="7"
            cy="7"
            r="5.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="1.6 1.8"
          />
        </svg>
      );
    case 'TODO':
      return (
        <svg {...common} className={cn(common.className, 'text-fg-2')}>
          <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case 'IN_PROGRESS':
      return (
        <svg {...common} className={cn(common.className, 'text-accent')}>
          <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z" fill="currentColor" />
        </svg>
      );
    case 'IN_REVIEW':
      return (
        <svg {...common} className={cn(common.className, 'text-accent')}>
          <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7 3.5 A3.5 3.5 0 1 1 3.5 7 L7 7 Z" fill="currentColor" />
        </svg>
      );
    case 'DONE':
      return (
        <svg {...common} className={cn(common.className, 'text-ok')}>
          <circle cx="7" cy="7" r="6.25" fill="currentColor" />
          <path
            d="M4.4 7.2 6.2 9 9.7 5.3"
            fill="none"
            stroke="var(--color-bg)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'CANCELED':
      return (
        <svg {...common} className={cn(common.className, 'text-fg-4')}>
          <circle cx="7" cy="7" r="6.25" fill="currentColor" />
          <path
            d="m5 5 4 4m0-4-4 4"
            stroke="var(--color-bg)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

/** Priority as bar height; urgent is the one filled red square. */
export function PriorityIcon({
  priority,
  className,
  title,
}: {
  priority: TaskPriorityDto;
  className?: string;
  title?: boolean;
}) {
  const label = PRIORITY_LABEL[priority];
  const a11y = title ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  if (priority === 'URGENT') {
    return (
      <svg viewBox="0 0 14 14" className={cn('size-3.5 shrink-0 text-danger', className)} {...a11y}>
        <rect x="1" y="1" width="12" height="12" rx="3" fill="currentColor" />
        <path d="M7 3.8v4" stroke="var(--color-bg)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="7" cy="10.1" r="0.95" fill="var(--color-bg)" />
      </svg>
    );
  }
  if (priority === 'NONE') {
    return (
      <svg viewBox="0 0 14 14" className={cn('size-3.5 shrink-0 text-fg-4', className)} {...a11y}>
        <path
          d="M2.5 7h2M6 7h2M9.5 7h2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  const filled = { HIGH: 3, MEDIUM: 2, LOW: 1 }[priority];
  return (
    <svg viewBox="0 0 14 14" className={cn('size-3.5 shrink-0 text-fg-2', className)} {...a11y}>
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={1.5 + i * 4}
          y={9 - i * 3}
          width="3"
          height={3 + i * 3}
          rx="0.8"
          fill="currentColor"
          opacity={i < filled ? 1 : 0.25}
        />
      ))}
    </svg>
  );
}

export function Avatar({ name, className }: { name: string | null; className?: string }) {
  const initials = (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-3 text-[9px] font-semibold text-fg-2 hairline',
        !name && 'border border-dashed border-line-strong bg-transparent shadow-none',
        className,
      )}
    >
      {initials}
    </span>
  );
}
