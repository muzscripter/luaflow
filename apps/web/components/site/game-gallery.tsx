'use client';

import type { ShowcaseGameDto } from '@luaflow/contracts';
import CircularCarousel, {
  type CircularCarouselItem,
} from '@/components/site/reactbits/CircularCarousel';

/*
 * A listed game's own Roblox screenshots on a slow cylinder. Only games a studio agreed to list
 * reach this component; pictures are repeated to fill the ring when a game has only a few.
 */

const MIN_CARDS = 8;

export function GameGallery({ game }: { game: ShowcaseGameDto }) {
  const pictures =
    game.media.length > 0 ? game.media : game.thumbnailUrl ? [game.thumbnailUrl] : [];
  if (pictures.length < 2) return null;
  const items: CircularCarouselItem[] = Array.from(
    { length: Math.max(MIN_CARDS, pictures.length) },
    (_, index) => ({
      src: pictures[index % pictures.length] ?? '',
      alt: `${game.name} screenshot ${(index % pictures.length) + 1}`,
    }),
  );
  return (
    <div className="relative h-[340px] w-full sm:h-[400px]">
      <CircularCarousel
        items={items}
        preset="cylinder"
        intro="rise"
        cardWidth={300}
        aspectRatio={16 / 9}
        gap={24}
        tilt={-5}
        curve={1}
        perspective={2500}
        autoplay="drift"
        speed={10}
        direction="left"
        snap
        pauseOnHover
        focusOnClick
        draggable
        fadeColor="#09090b"
        depthFade={0.6}
        innerShade={0.5}
        cornerRadius={14}
      />
    </div>
  );
}
