import { cn } from '@/lib/cn';

const AT = {
  top: '50% 0%',
  center: '50% 50%',
  bottom: '50% 100%',
} as const;

/**
 * A quiet glow behind a surface: the theme accent at low alpha fading to transparent. Static, so
 * reduced motion needs nothing. Sits behind content (put it first inside a `relative isolate`
 * parent) and never takes pointer events. Follows dark, light and Classic through `--color-accent`.
 */
export function SoftGlow({
  at = 'top',
  strength = 12,
  className,
}: {
  at?: keyof typeof AT;
  /** Accent percentage at the centre; keep it under about 20. */
  strength?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      data-soft-glow
      className={cn('pointer-events-none absolute inset-0 -z-10 rounded-[inherit]', className)}
      style={{
        backgroundImage: `radial-gradient(ellipse 55% 50% at ${AT[at]}, color-mix(in oklab, var(--color-accent) ${strength}%, transparent), transparent)`,
      }}
    />
  );
}
