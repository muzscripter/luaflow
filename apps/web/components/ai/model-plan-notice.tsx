'use client';

import { useEffect, useState } from 'react';
import { useAiModels } from '@/lib/conversations';

const storageKey = (orgId: string) => `shiplua:model-plan-notice:${orgId}`;

/**
 * Tells the member, once, that their plan moves a saved model, a conversation or scheduled agents
 * to another model. Dismissed per notice text, so a new change shows again.
 */
export function ModelPlanNotice({ orgId }: { orgId: string }) {
  const notice = useAiModels(orgId).data?.planNotice ?? null;
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(storageKey(orgId)));
    } catch {
      setDismissed(null);
    }
  }, [orgId]);
  if (!notice || dismissed === notice) return null;
  const dismiss = () => {
    setDismissed(notice);
    try {
      window.localStorage.setItem(storageKey(orgId), notice);
    } catch {
      // Private mode: the notice simply shows again next visit.
    }
  };
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded border border-line bg-surface-2 px-3 py-2 text-sm"
    >
      <span className="flex-1">{notice}</span>
      <button type="button" className="text-fg-2 underline" onClick={dismiss}>
        Got it
      </button>
    </div>
  );
}
