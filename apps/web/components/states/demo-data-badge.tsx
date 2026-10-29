/** Shown wherever data comes from a mock adapter or sample, never live Roblox data. */
export function DemoDataBadge({ label = 'Demo data' }: { label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-accent/[0.08] px-2 py-0.5 text-2xs font-medium whitespace-nowrap text-fg-2 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_25%,transparent)]">
      <span className="size-1 rounded-full bg-accent" aria-hidden />
      {label}
    </span>
  );
}
