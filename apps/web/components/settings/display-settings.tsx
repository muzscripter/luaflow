'use client';

import type { Density, Familiarity } from '@luaflow/contracts';
import { useOrg } from '@/components/app/org-context';
import { FAMILIARITY } from '@/components/home/familiarity-card';
import { Select } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { rangeLabel, RANGES, type Range } from '@/components/dash/range';
import { useMemberLayout, useUpdateLayout } from '@/lib/member-layout';

/**
 * How the app reads for this person in this studio: words and detail from their familiarity
 * with Roblox analytics, compact or roomy layout, and the range every game page opens on.
 */
export function DisplaySettings() {
  const { org, csrfToken } = useOrg();
  const layout = useMemberLayout(org.id);
  const update = useUpdateLayout(org.id, csrfToken);
  const data = layout.data;
  return (
    <Panel
      title="Display"
      description="Just for you in this studio. Saved to your account, so it follows you."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-1 text-xs text-fg-3">
          <span className="block font-medium text-fg">Roblox analytics experience</span>
          <Select
            value={data?.familiarity ?? 'some'}
            disabled={!data}
            onChange={(e) => update.mutate({ familiarity: e.target.value as Familiarity })}
          >
            {(Object.keys(FAMILIARITY) as Familiarity[]).map((level) => (
              <option key={level} value={level}>
                {FAMILIARITY[level].label}
              </option>
            ))}
          </Select>
          <span className="block">{FAMILIARITY[data?.familiarity ?? 'some'].detail}</span>
        </label>
        <label className="space-y-1 text-xs text-fg-3">
          <span className="block font-medium text-fg">Layout</span>
          <Select
            value={data?.density ?? 'roomy'}
            disabled={!data}
            onChange={(e) => update.mutate({ density: e.target.value as Density })}
          >
            <option value="roomy">Roomy</option>
            <option value="compact">Compact (big screens)</option>
          </Select>
          <span className="block">Compact fits more on a big screen. Phones stay roomy.</span>
        </label>
        <label className="space-y-1 text-xs text-fg-3">
          <span className="block font-medium text-fg">Game pages open on</span>
          <Select
            value={data?.range ?? '28d'}
            disabled={!data}
            onChange={(e) => update.mutate({ range: e.target.value as Range })}
          >
            {RANGES.map((r) => (
              <option key={r} value={r}>
                {rangeLabel(r)}
              </option>
            ))}
          </Select>
          <span className="block">Changing the range on any game page also sets this.</span>
        </label>
      </div>
    </Panel>
  );
}
