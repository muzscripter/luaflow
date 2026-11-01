'use client';

import Link from 'next/link';

/**
 * The "start now" request every checkout needs. EU/UK consumers have 14 days to withdraw; by
 * asking to start straight away they agree a refund then covers only what they have not used.
 * The API refuses a checkout without it and records the wording version with the checkout.
 */
export function StartNowConsent({
  id,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer gap-3 text-sm text-fg-2">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
      />
      <span>
        Start my purchase straight away. I understand that if I withdraw within 14 days (a right
        consumers in the EU and UK have), I only get back the part I have not used. See the{' '}
        <Link
          href="/refunds"
          target="_blank"
          className="underline underline-offset-4 hover:text-fg"
        >
          refund policy
        </Link>
        .
      </span>
    </label>
  );
}
