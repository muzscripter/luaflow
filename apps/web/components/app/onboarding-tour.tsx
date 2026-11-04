'use client';

import { ONBOARDING_TOUR, ONBOARDING_TOUR_VERSION } from '@luaflow/contracts';
import { DialogShell } from '@/components/ui/dialog';
import { useEffect, useState } from 'react';
import { ConnectAiStep } from '@/components/onboarding/connect-ai-step';
import { LiveConnectStep } from '@/components/onboarding/live-connect-step';
import { Button } from '@/components/ui/button';
import { useMe } from '@/lib/queries';
import { useOrg } from './org-context';
import { shouldAutoOpen } from '@/lib/tour';

const OPEN_EVENT = 'shiplua:tour';
/** The tour slide the dashboard replaces with the live connect step. */
const CONNECT_SLIDE = 'connect';
/** The tour slide the dashboard replaces with the two-path AI setup. */
const AI_SLIDE = 'agent';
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
    if (createdAt && shouldAutoOpen(createdAt, readSeen())) {
      // Opens by itself once. A reload or a new tab doesn't bring it back; Help → Take the tour does.
      markSeen();
      setOpen(true);
    }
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
  const live = slide.id === CONNECT_SLIDE && can('project.create');
  const aiStep = slide.id === AI_SLIDE;
  const last = index === ONBOARDING_TOUR.length - 1;

  return (
    <DialogShell
      open={open}
      onOpenChange={close}
      eyebrow={`Welcome to shipLua · ${index + 1} of ${ONBOARDING_TOUR.length}`}
      title={slide.title}
      description={
        live
          ? 'Connect a game now, or skip and add one later.'
          : aiStep
            ? 'Pick how you want to use AI. You can change it any time.'
            : slide.body
      }
      closeLabel="Close the tour"
    >
      {live ? (
        <div className="mt-4 max-h-[50vh] overflow-y-auto">
          <LiveConnectStep />
        </div>
      ) : aiStep ? (
        <div className="mt-4 max-h-[50vh] overflow-y-auto">
          <ConnectAiStep />
        </div>
      ) : null}
      <div className="-mx-5 -mb-5 mt-5 flex items-center justify-between gap-3 border-t border-line px-5 py-3">
        <div
          role="group"
          className="flex gap-1.5"
          aria-label={`Step ${index + 1} of ${ONBOARDING_TOUR.length}`}
        >
          {ONBOARDING_TOUR.map((item, dot) => (
            <span
              key={item.id}
              aria-hidden
              className={`size-1.5 rounded-full ${dot === index ? 'bg-fg' : 'bg-line-strong'}`}
            />
          ))}
        </div>
        <div className="flex gap-2">
          {index > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => setIndex((value) => value - 1)}>
              Back
            </Button>
          ) : null}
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
    </DialogShell>
  );
}
