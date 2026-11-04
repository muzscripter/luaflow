'use client';

import type { HomePinDto } from '@luaflow/contracts';
import { Pin } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { samePin, togglePin, useMemberLayout, useUpdateLayout } from '@/lib/member-layout';

/** "Pin to Home" for a number or an agent: it shows on this member's own Home only. */
export function PinToHome({ pin, label }: { pin: HomePinDto; label: string }) {
  const { org, csrfToken } = useOrg();
  const layout = useMemberLayout(org.id);
  const update = useUpdateLayout(org.id, csrfToken);
  const toast = useToast();
  const pins = layout.data?.homePins ?? [];
  const pinned = pins.some((p) => samePin(p, pin));
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${label} from Home` : `Pin ${label} to Home`}
      title={pinned ? 'Pinned to your Home' : 'Pin to your Home'}
      disabled={layout.isPending || update.isPending}
      onClick={() =>
        update.mutate(
          { homePins: togglePin(pins, pin) },
          {
            onSuccess: () =>
              toast({
                title: pinned ? 'Unpinned' : 'Pinned to Home',
                description: pinned ? `${label} left your Home.` : `${label} is on your Home now.`,
              }),
          },
        )
      }
    >
      <Pin aria-hidden className={cn(pinned && 'fill-current')} />
      {pinned ? 'Pinned' : 'Pin'}
    </Button>
  );
}
