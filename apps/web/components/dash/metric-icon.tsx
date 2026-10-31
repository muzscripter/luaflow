import { Clock, Coins, Repeat2, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { MetricFamily } from './metric-meta';

/** One icon per family, drawn in fg-3 beside the label. Colour is kept for the change chip. */
const FAMILY: Record<MetricFamily, LucideIcon> = {
  players: Users,
  retention: Repeat2,
  revenue: Coins,
  stability: ShieldCheck,
  engagement: Clock,
};

/** The family's icon. Decorative: the label beside it names the metric. */
export function MetricIcon({
  family,
  className,
}: {
  family: MetricFamily | undefined;
  className?: string;
}) {
  if (!family) return null;
  const Icon = FAMILY[family];
  return <Icon aria-hidden className={cn('size-3.5 shrink-0 text-fg-3', className)} />;
}
