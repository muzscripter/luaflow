'use client';

import type { LibraryItemDto } from '@luaflow/contracts';
import { Pin } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useLibrary, usePinMutation } from '@/lib/library';

/** Pin or unpin a conversation or experience from its own page. */
export function PinButton({ kind, id }: Pick<LibraryItemDto, 'kind' | 'id'>) {
  const { org, csrfToken } = useOrg();
  const library = useLibrary(org.id);
  const pin = usePinMutation(org.id, csrfToken);
  const saved = library.data?.pinned.some((item) => item.kind === kind && item.id === id) ?? false;
  const pinned = pin.isPending ? Boolean(pin.variables.pinned) : saved;
  return (
    <Button
      variant="ghost"
      aria-pressed={pinned}
      disabled={library.isPending || pin.isPending}
      onClick={() => pin.mutate({ kind, id, pinned: !pinned })}
    >
      <Pin className={cn(pinned && 'fill-current')} aria-hidden />
      {pinned ? 'Pinned' : 'Pin'}
    </Button>
  );
}
