'use client';

import type { ShowcaseResponse } from '@luaflow/contracts';
import { useEffect, useState } from 'react';
import InfiniteMenu, { type InfiniteMenuItem } from '@/components/site/reactbits/InfiniteMenu';
import { formatCompact } from '@/lib/format';

/*
 * Listed experiences on a draggable sphere of their own Roblox screenshots; each tile opens the
 * game. Only games a studio agreed to list reach this component. Without WebGL 2 it renders
 * nothing and the page's regular game cards carry the listing.
 */

export function ExperienceSphere({ data }: { data: ShowcaseResponse }) {
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    setSupported(Boolean(document.createElement('canvas').getContext('webgl2')));
  }, []);

  const items: InfiniteMenuItem[] = data.games.flatMap((game) => {
    const pictures =
      game.media.length > 0 ? game.media : game.thumbnailUrl ? [game.thumbnailUrl] : [];
    const playing = game.playing !== null ? `${formatCompact(game.playing)} playing now` : null;
    return pictures.map((image) => ({
      image,
      title: game.name,
      description: [game.studio, playing].filter(Boolean).join(' · '),
      link: game.url,
    }));
  });

  if (!supported || items.length === 0) return null;

  return (
    <div className="relative h-[520px] w-full sm:h-[600px]">
      <InfiniteMenu
        items={items}
        count={160}
        tileSize={0.63}
        roundness={0.2}
        zoom={1.65}
        pullBack={1}
        stretch={0.6}
        inertia={0.6}
        autoplay={3}
        grayscale
        dim={0.5}
        intro
        showInfo
        theme="dark"
        accentColor="#ffffff"
      />
    </div>
  );
}
