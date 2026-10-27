import type { OrgDto } from '@luaflow/contracts';
import { apiUrl } from '@/lib/api';
import { cn } from '@/lib/cn';

/**
 * The studio's uploaded icon, or its first letter. The icon URL carries the upload time, so a
 * new icon shows at once while an unchanged one comes from the browser cache.
 */
export function StudioIcon({
  org,
  className,
}: {
  org: Pick<OrgDto, 'id' | 'name' | 'iconUpdatedAt'>;
  className?: string;
}) {
  const base = cn(
    'flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-3 hairline',
    className,
  );
  if (org.iconUpdatedAt) {
    return (
      // Member-only image behind the session cookie; next/image would proxy it for nothing.
      <img
        src={apiUrl(`/orgs/${org.id}/icon?v=${encodeURIComponent(org.iconUpdatedAt)}`)}
        alt=""
        width={28}
        height={28}
        decoding="async"
        className={cn(base, 'object-cover')}
      />
    );
  }
  return (
    <span aria-hidden className={cn(base, 'font-display text-xs font-semibold text-fg')}>
      {org.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
