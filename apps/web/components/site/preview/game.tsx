import { Image as ImageIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/*
 * The game the homepage previews are built around. When Roblox answers it is a real public game
 * (icon and live player count only); the page labels it as an example, never a customer.
 */

export interface PreviewGame {
  name: string;
  iconUrl: string | null;
  /** Live public player count, or null when Roblox did not answer. */
  playing: number | null;
}

export const FALLBACK_GAME: PreviewGame = { name: 'Harbor Tycoon', iconUrl: null, playing: null };

export function GameIcon({ game, className }: { game: PreviewGame; className?: string }) {
  if (game.iconUrl) {
    return (
      // Roblox serves icons from its CDN; next/image would proxy them for no gain.
      <img
        src={game.iconUrl}
        alt=""
        width={64}
        height={64}
        decoding="async"
        className={cn('size-4 shrink-0 rounded-[4px] object-cover', className)}
      />
    );
  }
  // No icon from Roblox: a plain placeholder like Roblox's own default thumbnail.
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-[4px] bg-[#3a3d44] text-[#8b8f99]',
        className,
      )}
    >
      <ImageIcon className="size-[55%]" strokeWidth={1.75} />
    </span>
  );
}
