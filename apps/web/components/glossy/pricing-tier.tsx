import { Check } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * Pricing card in the style muz liked (Vetra / 21st): big price, one-line pitch, a full-width
 * button, the plan's key limits, then what it adds to the plan below ("Everything in Pro, plus").
 * What a plan lacks is shown once, in the compare table under the cards. The featured card gets a brand-blue rim, a blue light in its corner and
 * the blue button; the others get a white button. Pass `price={null}` for a plan that isn't priced.
 */
export function PricingTier({
  name,
  price,
  period,
  pitch,
  cta,
  note,
  status,
  keyLimits,
  addsLabel,
  adds,
  featured = false,
  className,
}: {
  name: string;
  price: string | null;
  period?: string;
  pitch: string;
  cta: { label: string; href: string };
  note?: string;
  /** A real state such as "Available now" or "Planned". */
  status?: string;
  /** Games, AI credits and Market opportunities, worded alike on every card. */
  keyLimits: string[];
  /** "Includes" on the first plan, "Everything in <plan below>, plus" on the others. */
  addsLabel: string;
  adds: ReactNode[];
  featured?: boolean;
  className?: string;
}) {
  return (
    <article
      className={cn(
        'relative isolate flex h-full flex-col overflow-hidden rounded-[24px] bg-[#0b0c10] p-7 sm:p-8',
        'shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_0_0_1px_rgb(255_255_255/0.08),0_2px_4px_rgb(0_0_0/0.5),0_24px_48px_-20px_rgb(0_0_0/0.8)]',
        featured &&
          'shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_0_0_1px_color-mix(in_oklab,var(--color-brand,#2f5bff)_70%,transparent),0_2px_4px_rgb(0_0_0/0.5),0_32px_80px_-32px_color-mix(in_oklab,var(--color-brand,#2f5bff)_45%,transparent)]',
        className,
      )}
    >
      {featured ? (
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-24 -z-10 size-80 rounded-full opacity-60 blur-3xl"
          style={{
            background:
              'radial-gradient(closest-side, color-mix(in oklab, var(--color-brand, #2f5bff) 45%, transparent), transparent)',
          }}
        />
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-medium text-fg">{name}</h3>
        {status ? (
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-xs ring-1 ring-inset',
              featured
                ? 'bg-[color-mix(in_oklab,var(--color-brand,#2f5bff)_18%,transparent)] text-fg ring-[color-mix(in_oklab,var(--color-brand,#2f5bff)_50%,transparent)]'
                : 'text-fg-2 ring-white/15',
            )}
          >
            {status}
          </span>
        ) : null}
      </div>
      <p className="mt-6 flex min-h-12 items-baseline gap-1">
        {price === null ? (
          <span className="text-3xl font-semibold tracking-[-0.03em] text-fg-2">
            Not priced yet
          </span>
        ) : (
          <>
            <span className="text-5xl font-semibold tracking-[-0.04em] text-fg tabular-nums">
              {price}
            </span>
            {period ? <span className="text-base text-fg-2">{period}</span> : null}
          </>
        )}
      </p>
      <p className="mt-4 min-h-18 text-sm leading-6 text-fg-2">{pitch}</p>
      <Link
        href={cta.href}
        className={cn(
          'mt-7 inline-flex h-11 w-full items-center justify-center rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0c10]',
          featured
            ? 'bg-[var(--color-brand,#2f5bff)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_8px_24px_-8px_color-mix(in_oklab,var(--color-brand,#2f5bff)_70%,transparent)] hover:brightness-110 focus-visible:ring-[var(--color-brand,#2f5bff)]'
            : 'bg-fg text-bg hover:bg-white focus-visible:ring-fg',
        )}
      >
        {cta.label}
      </Link>
      {note ? <p className="mt-3 text-center text-xs text-fg-2">{note}</p> : null}
      <ul className="mt-8 space-y-2 border-t border-white/[0.06] pt-6">
        {keyLimits.map((line) => (
          <li key={line} className="text-sm font-medium leading-6 text-fg tabular-nums">
            {line}
          </li>
        ))}
      </ul>
      {adds.length > 0 ? (
        <>
          <p className="mt-6 text-xs text-fg-3">{addsLabel}</p>
          <ul className="mt-3 space-y-2.5">
            {adds.map((item, index) => (
              <li key={index} className="flex items-start gap-3 text-sm leading-6 text-fg-2">
                <Check
                  aria-hidden
                  className="mt-1 size-3.5 shrink-0 text-[var(--color-brand,#2f5bff)]"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </article>
  );
}
