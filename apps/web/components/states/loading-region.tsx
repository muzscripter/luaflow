'use client';

import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';

const InsideRegion = createContext(false);

/** A region stays quiet when told to, or when another region already announces the page. */
export function regionIsSilent(silent: boolean | undefined, inside: boolean): boolean {
  return silent ?? inside;
}

/**
 * Wraps a group of skeletons: the region is `aria-busy` and carries one screen-reader status for
 * the whole section. Skeletons themselves stay silent. A page should expose exactly one
 * `role=status`: regions nested in another region, or marked `silent`, omit theirs.
 */
export function LoadingRegion({
  label = 'Loading',
  as: Tag = 'div',
  className,
  style,
  silent,
  children,
}: {
  label?: string;
  as?: 'div' | 'span';
  className?: string;
  style?: CSSProperties;
  silent?: boolean;
  children: ReactNode;
}) {
  const quiet = regionIsSilent(silent, useContext(InsideRegion));
  return (
    <InsideRegion.Provider value>
      <Tag aria-busy="true" className={className} style={style}>
        {quiet ? null : (
          <span role="status" className="sr-only">
            {label}
          </span>
        )}
        {children}
      </Tag>
    </InsideRegion.Provider>
  );
}
