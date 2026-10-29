'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  defaultHomeLayout,
  loadHomeLayout,
  saveHomeLayout,
  type HomeCardId,
  type HomeLayout,
} from './home-layout';

/** Studio Home card order and visibility, remembered on this browser per org. */
export function useHomeLayout(orgId: string) {
  const [layout, setLayout] = useState<HomeLayout>(defaultHomeLayout);
  useEffect(() => {
    setLayout(loadHomeLayout(orgId));
  }, [orgId]);

  const update = useCallback(
    (next: HomeLayout | ((current: HomeLayout) => HomeLayout)) => {
      setLayout((current) => {
        const value = typeof next === 'function' ? next(current) : next;
        saveHomeLayout(orgId, value);
        return value;
      });
    },
    [orgId],
  );

  const isHidden = useCallback((id: HomeCardId) => layout.hidden.includes(id), [layout.hidden]);

  return { layout, update, isHidden };
}
