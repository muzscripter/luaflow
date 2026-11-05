'use client';

import type { SignupMode } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Field, Input } from '@/components/ui/field';
import { apiFetch } from '@/lib/api';
import { pendingBetaCode } from './beta-code-field';

const STORED_CODE = 'shiplua.inviteCode';

/** Read an invite from the URL hash (`#invite=…`) or a legacy `?invite=` query, then clear it. */
function takeInviteFromLocation(): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    const fromHash = url.hash.match(/(?:^|#|&)invite=([^&]*)/i)?.[1] ?? '';
    const fromQuery = url.searchParams.get('invite') ?? '';
    const raw = (fromHash || fromQuery).slice(0, 40);
    if (!raw) return '';
    const code = decodeURIComponent(raw).slice(0, 40);
    url.searchParams.delete('invite');
    // Drop only the invite from the hash; keep an empty hash out of the address bar.
    url.hash = '';
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    window.sessionStorage.setItem(STORED_CODE, code);
    return code;
  } catch {
    return '';
  }
}

/** The invite code from the link, kept for the length of a Roblox sign-in round trip. */
export function useInviteCode(): string {
  const [code, setCode] = useState('');
  useEffect(() => {
    try {
      const fromLink = takeInviteFromLocation();
      setCode(fromLink || window.sessionStorage.getItem(STORED_CODE) || '');
    } catch {
      // Storage can be off; the code then only works if typed by hand.
    }
  }, []);
  return code;
}

export function forgetInviteCode() {
  try {
    window.sessionStorage.removeItem(STORED_CODE);
  } catch {
    // Nothing stored.
  }
}

/** "What's a code?": a small tooltip that opens on hover, focus or tap and closes on Escape. */
function CodeHelp() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const refocusing = useRef(false);
  // After Escape the pointer may still be over the tip; ignore hover until it leaves.
  const dismissed = useRef(false);
  // Escape closes the tip however it opened (hover, focus, click, tap) and keeps focus on the
  // button. Listening on the document covers a tap that left focus elsewhere.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      dismissed.current = true;
      setOpen(false);
      // Focusing the button would reopen the tip through onFocus; skip that one event.
      refocusing.current = true;
      trigger.current?.focus({ preventScroll: true });
      refocusing.current = false;
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  // The card clips overflow, so the tip lives on <body> and is placed from the button's rect:
  // above when it fits (else below), kept 8px inside the viewport, re-placed on scroll/resize.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const a = trigger.current?.getBoundingClientRect();
      const t = tip.current;
      if (!a || !t) return;
      const w = Math.min(256, window.innerWidth - 16);
      const h = t.offsetHeight;
      const top = a.top - h - 4 >= 8 ? a.top - h - 4 : a.bottom + 4;
      t.style.width = `${w}px`;
      t.style.left = `${Math.max(8, Math.min(a.left, window.innerWidth - w - 8))}px`;
      t.style.top = `${Math.max(8, Math.min(top, window.innerHeight - h - 8))}px`;
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  return (
    <span
      className="inline-block"
      // Hover is for mouse and pen; a tap opens through focus and click, and the emulated
      // mouse events that follow a tap must not close it again.
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch' && !dismissed.current) setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'touch') return;
        dismissed.current = false;
        setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => {
          dismissed.current = false;
          setOpen(true);
        }}
        onFocus={() => {
          if (!refocusing.current) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        className="inline-flex min-h-11 items-center text-fg-2 underline underline-offset-4 hover:text-fg sm:min-h-0"
      >
        What’s a code?
      </button>
      {open
        ? createPortal(
            <span
              ref={tip}
              id={id}
              role="tooltip"
              className="fixed z-50 rounded-lg bg-surface-2 p-3 text-xs leading-5 text-fg-2 shadow-lg hairline"
            >
              An invite code (INV-…) comes from someone already on shipLua, and a referral code
              (REF-…) from a friend. A beta code (SL-…) adds studio credits once your studio exists.
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

/**
 * The one code field on sign-up: an invite or referral code, or a beta code (credits, carried to
 * Billing; see splitSignupCode). Shown open when sign-up is invite-only or a code came with the
 * link; otherwise it stays behind a small link so it doesn't look required. The value is sent
 * only in the signup POST body — never left in a query string.
 */
export function AccessCodeField({ error }: { error?: string | undefined }) {
  const invite = useInviteCode();
  const [beta, setBeta] = useState('');
  useEffect(() => setBeta(pendingBetaCode()), []);
  const code = invite || beta;
  const [open, setOpen] = useState(false);
  const mode = useQuery({
    queryKey: ['auth', 'signup-mode'],
    queryFn: () => apiFetch<SignupMode>('/auth/signup-mode'),
    staleTime: 60_000,
  });
  const inviteOnly = mode.data?.inviteOnly ?? true;
  const shown = open || inviteOnly || Boolean(code) || Boolean(error);

  if (!shown) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-fg-3 underline-offset-4 hover:text-fg hover:underline"
      >
        Have an invite or beta code?
      </button>
    );
  }
  return (
    <Field
      label="Invite or beta code"
      htmlFor="accessCode"
      hint={
        <>
          {inviteOnly ? (
            <>
              shipLua is invite-only for now. Enter the code from your invite, or{' '}
              <Link href="/request-access" className="text-fg underline underline-offset-4">
                ask for access
              </Link>
              .
            </>
          ) : (
            'Optional. Enter an invite, referral or beta code.'
          )}{' '}
          <CodeHelp />
        </>
      }
      error={error}
    >
      <Input
        // Remount when the stored code arrives so the field shows it.
        key={code}
        id="accessCode"
        name="accessCode"
        autoComplete="off"
        spellCheck={false}
        defaultValue={code}
        placeholder="INV-…, REF-… or SL-…"
        maxLength={40}
        required={inviteOnly}
        aria-invalid={Boolean(error)}
        className="font-mono uppercase placeholder:normal-case"
      />
    </Field>
  );
}
