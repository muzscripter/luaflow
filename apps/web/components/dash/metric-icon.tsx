import { Clock, Coins, Repeat2, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { MetricFamily } from './metric-meta';

/** Icon and theme-token colours per family, defined once. No yellow or orange; no brand cobalt. */
const FAMILY: Record<MetricFamily, { Icon: LucideIcon; chip: string }> = {
  players: { Icon: Users, chip: 'bg-accent/15 text-accent' },
  retention: { Icon: Repeat2, chip: 'bg-ok/15 text-ok' },
  revenue: { Icon: Coins, chip: 'bg-sev-info/15 text-fg-2' },
  stability: { Icon: ShieldCheck, chip: 'bg-danger/15 text-danger' },
  engagement: { Icon: Clock, chip: 'bg-sev-low/15 text-sev-low' },
};

/** A small coloured chip with the family's icon. Decorative: the label beside it names the metric. */
export function MetricIcon({
  family,
  className,
}: {
  family: MetricFamily | undefined;
  className?: string;
}) {
  if (!family) return null;
  const { Icon, chip } = FAMILY[family];
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-md',
        chip,
        className,
      )}
    >
      <Icon className="size-3" />
    </span>
  );
}
