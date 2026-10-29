import type { CSSProperties, ReactNode } from 'react';

/**
 * Wraps a group of skeletons: the region is `aria-busy` and carries one screen-reader status for
 * the whole section. Skeletons themselves stay silent.
 */
export function LoadingRegion({
  label = 'Loading',
  as: Tag = 'div',
  className,
  style,
  children,
}: {
  label?: string;
  as?: 'div' | 'span';
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <Tag aria-busy="true" className={className} style={style}>
      <span role="status" className="sr-only">
        {label}
      </span>
      {children}
    </Tag>
  );
}
