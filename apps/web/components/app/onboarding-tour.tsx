'use client';

import { ONBOARDING_TOUR, ONBOARDING_TOUR_VERSION } from '@luaflow/contracts';
import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useState } from 'react';
import { ConnectAiStep } from '@/components/onboarding/connect-ai-step';
import { LiveConnectStep } from '@/components/onboarding/live-connect-step';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useMe } from '@/lib/queries';
import { useOrg } from './org-context';
import { shouldAutoOpen } from '@/lib/tour';

const OPEN_EVENT = 'shiplua:tour';
/** The tour slide the dashboard replaces with the live connect step. */
const CONNECT_SLIDE = 'Connect your game';
/** The tour slide the dashboard replaces with the two-path AI setup. */
const AI_SLIDE = 'Connect your AI';
const SEEN_KEY = `shiplua.tour.v${ONBOARDING_TOUR_VERSION}`;

/** Opens the tour from anywhere in the dashboard (Help menu). */
export function openTour() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

function readSeen(): string | null {
  try {
    return window.localStorage.getItem(SEEN_KEY);
  } catch {
    return 'unavailable';
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage blocked: the tour may show again next time, which is harmless.
  }
}

/** The short first-run tour. Mounted once in the dashboard shell. */
export function OnboardingTour() {
  const me = useMe();
  const { can } = useOrg();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const createdAt = me.data?.user.createdAt;

  useEffect(() => {
    if (createdAt && shouldAutoOpen(createdAt, readSeen())) setOpen(true);
  }, [createdAt]);

  useEffect(() => {
    const onOpen = () => {
      setIndex(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  const close = (next: boolean) => {
    if (!next) {
      markSeen();
      setIndex(0);
    }
    setOpen(next);
  };
  const slide = ONBOARDING_TOUR[index] ?? ONBOARDING_TOUR[0];
  // On the dashboard the connect slide is the real thing: get the plugin, then wait for Studio.
  const live = slide.title === CONNECT_SLIDE && can('project.create');
  const aiStep = slide.title === AI_SLIDE;
  const last = index === ONBOARDING_TOUR.length - 1;

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-lg bg-surface shadow-pop hairline">
          <div className="flex items-start justify-between gap-4 px-5 pt-5">
            <div>
              <p className="text-2xs font-medium text-accent">
                Welcome to shipLua · {index + 1} of {ONBOARDING_TOUR.length}
              </p>
              <Dialog.Title className="mt-1 text-base font-semibold tracking-tight">
                {slide.title}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close the tour">
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="px-5 pt-2 pb-5 text-sm leading-6 text-fg-2">
            {live
              ? 'Connect a game now, or skip and add one later.'
              : aiStep
                ? 'Pick how you want to use AI. You can change it any time.'
                : slide.body}
          </Dialog.Description>
          {live ? (
            <div className="max-h-[50vh] overflow-y-auto px-5 pb-5">
              <LiveConnectStep />
            </div>
          ) : aiStep ? (
            <div className="max-h-[50vh] overflow-y-auto px-5 pb-5">
              <ConnectAiStep />
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3">
            <div className="flex gap-1.5" aria-hidden>
              {ONBOARDING_TOUR.map((item, dot) => (
                <span
                  key={item.title}
                  className={cn(
                    'size-1.5 rounded-full',
                    dot === index ? 'bg-brand' : 'bg-line-strong',
                  )}
                />
              ))}
            </div>
            <div className="flex gap-2">
              {!last ? (
                <Button variant="ghost" size="sm" onClick={() => close(false)}>
                  Skip
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="primary"
                onClick={() => (last ? close(false) : setIndex((value) => value + 1))}
              >
                {last ? 'Get started' : 'Next'}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
