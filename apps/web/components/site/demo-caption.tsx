import { DemoDataBadge } from '@/components/states/demo-data-badge';

/** The one "Demo data" note under a section of mockups; the mockups themselves carry no badge. */
export function DemoCaption({ children }: { children?: string }) {
  return (
    <p className="mt-3 flex flex-wrap items-center justify-center gap-2 text-center text-xs text-fg-2">
      <DemoDataBadge />
      {children}
    </p>
  );
}
