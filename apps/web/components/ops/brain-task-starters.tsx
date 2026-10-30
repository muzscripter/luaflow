'use client';

import { Map as MapIcon, Megaphone, MessagesSquare, Repeat, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Suggestion, Suggestions } from '@/components/ai/suggestion';

/**
 * The studio assistant's game tasks, as Brain starters. Same five jobs and labels; the answer
 * comes from Brain, which reads the game's numbers, feedback and code reviews with the member's
 * role and proposes plans for a person to accept.
 */
export const BRAIN_TASK_STARTERS: { label: string; prompt: string; icon: LucideIcon }[] = [
  {
    label: 'Plan my next update',
    prompt:
      'Plan the next update for this game: what to ship next, what to queue after it, and what to drop. Use player feedback, open code review findings and our goals.',
    icon: MapIcon,
  },
  {
    label: 'What are players saying?',
    prompt:
      'What are players saying about this game? Group the feedback into themes, say roughly how many players raise each, and which to act on first.',
    icon: MessagesSquare,
  },
  {
    label: 'How can this earn more?',
    prompt:
      'How can this game earn more? Look at products, passes and purchase handling, flag purchase risks first, and avoid anything that pressures players to spend.',
    icon: Wallet,
  },
  {
    label: 'Keep players coming back',
    prompt:
      'How do we keep players coming back to this game? Cover the first session, daily reasons to return and longer goals, tied to our numbers.',
    icon: Repeat,
  },
  {
    label: 'Write update notes',
    prompt:
      'Write short, friendly update notes for players about what changed in this game since the last update. Leave out internal details.',
    icon: Megaphone,
  },
];

/** A row of game tasks under the starters. Shown only with a game picked, since each is about one. */
export function BrainTaskStarters({
  disabled,
  onPick,
}: {
  disabled?: boolean;
  onPick: (prompt: string) => void;
}) {
  return (
    <section aria-label="Tasks for this game" className="space-y-1">
      <h3 className="px-1 text-2xs font-medium text-fg-3">For this game</h3>
      <Suggestions className="px-0">
        {BRAIN_TASK_STARTERS.map(({ label, prompt, icon }) => (
          <Suggestion key={label} icon={icon} disabled={disabled} onClick={() => onPick(prompt)}>
            {label}
          </Suggestion>
        ))}
      </Suggestions>
    </section>
  );
}
