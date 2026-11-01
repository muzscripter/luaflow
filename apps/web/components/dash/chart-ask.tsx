'use client';

import { createContext, useContext, useEffect, useId, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

/*
 * "Ask about any chart". The app shell provides `ask`, which opens Brain with a question; the
 * chart frame adds an Ask button and a "Why did this happen?" strip for a clicked point, and
 * registers itself so ⌘K can offer "Ask about <chart>". Outside the app (public pages) there is
 * no provider, so charts show no Ask controls.
 */

export interface ChartAsk {
  ask: (question: string) => void;
}

const ChartAskContext = createContext<ChartAsk | null>(null);

export function ChartAskProvider({ value, children }: { value: ChartAsk | null; children: ReactNode }) {
  return <ChartAskContext.Provider value={value}>{children}</ChartAskContext.Provider>;
}

export function useChartAsk(): ChartAsk | null {
  return useContext(ChartAskContext);
}

/** A chart's numbers as short plain text for the question: newest rows, at most 14. */
export interface ChartDigest {
  title: string;
  subtitle?: string;
  rows: readonly string[];
}

const MAX_ROWS = 14;

/** The question for Brain: the chart, its numbers, then a clicked point, a typed question, or "explain". */
export function chartQuestion(
  digest: ChartDigest,
  about: { point?: string; question?: string } = {},
): string {
  const head = `About the chart “${digest.title}”${digest.subtitle ? ` (${digest.subtitle})` : ''} on this page.`;
  const data = digest.rows.length
    ? ` Its latest numbers: ${digest.rows.slice(-MAX_ROWS).join('; ')}.`
    : '';
  const ask = about.point
    ? ` Look at ${about.point}. Why did this happen? Say what was measured, what might explain it, and what to check first.`
    : about.question
      ? ` My question: ${about.question}`
      : ' What does it show, what changed, and what should I check first? Keep what was measured apart from what might explain it.';
  return `${head}${data}${ask}`;
}

/** One clicked point, for "Why did this happen?". */
export interface PickedPoint {
  /** The row's x value, as in the data. */
  x: string;
  /** "Oct 28: Players 1,204", already formatted for people. */
  text: string;
}

/** The frame's handler for a clicked point; a chart inside a frame calls it. */
export const ChartPickContext = createContext<((point: PickedPoint) => void) | null>(null);

export function useChartPick() {
  return useContext(ChartPickContext);
}

// ── Registry for ⌘K ──

type Entry = { id: string; digest: ChartDigest };
let entries: readonly Entry[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Charts on screen now, in mount order, for the command palette. */
export function useRegisteredCharts(): readonly Entry[] {
  return useSyncExternalStore(
    subscribe,
    () => entries,
    () => entries,
  );
}

export function useRegisterChart(digest: ChartDigest | null) {
  const id = useId();
  const key = digest ? `${digest.title}\u0000${digest.subtitle ?? ''}\u0000${digest.rows.join('|')}` : '';
  useEffect(() => {
    if (!digest) return;
    entries = [...entries.filter((e) => e.id !== id), { id, digest }];
    emit();
    return () => {
      entries = entries.filter((e) => e.id !== id);
      emit();
    };
    // The key holds everything the digest says.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, key]);
}
