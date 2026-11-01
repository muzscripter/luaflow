import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * Product screenshot in a lit device frame: a thick dark bezel whose rim catches blue light along
 * the top, window dots, and a wide soft glow behind the top edge. Children are the screen.
 */
export function DeviceFrame({
  children,
  className,
  dots = true,
}: {
  children: ReactNode;
  className?: string;
  dots?: boolean;
}) {
  return (
    <div className={cn('relative', className)}>
      {/* Light behind the top edge. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-[8%] -top-16 h-40 rounded-full opacity-70 blur-3xl"
        style={{
          background:
            'radial-gradient(closest-side, color-mix(in oklab, var(--color-brand, #2f5bff) 55%, transparent), transparent)',
        }}
      />
      {/* Rim: a 1px gradient border, bright blue at the top fading to white/6% at the bottom. */}
      <div
        className="relative rounded-[22px] p-px shadow-[0_2px_4px_rgb(0_0_0/0.5),0_24px_48px_-16px_rgb(0_0_0/0.8),0_64px_120px_-40px_rgb(0_0_0/0.9)]"
        style={{
          background:
            'linear-gradient(180deg, color-mix(in oklab, var(--color-brand, #2f5bff) 70%, white 10%) 0%, rgb(255 255 255 / 0.14) 18%, rgb(255 255 255 / 0.06) 60%, rgb(255 255 255 / 0.04) 100%)',
        }}
      >
        <div className="rounded-[21px] bg-[#0b0c10] p-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]">
          {dots ? (
            <div aria-hidden className="flex gap-1.5 px-2 pt-1 pb-2.5">
              <span className="size-2.5 rounded-full bg-[#ff5f57]" />
              <span className="size-2.5 rounded-full bg-status-warn" />
              <span className="size-2.5 rounded-full bg-[#28c840]" />
            </div>
          ) : null}
          <div className="overflow-hidden rounded-[14px] ring-1 ring-white/[0.06]">{children}</div>
        </div>
      </div>
    </div>
  );
}
