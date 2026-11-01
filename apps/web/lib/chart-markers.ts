import type { ExperimentDto, LiveOpsEventDto, ReleaseDto } from '@luaflow/contracts';

/*
 * What happened on a day, for the dashed lines on every game chart: updates shipped, LiveOps
 * events starting and A/B tests starting. Pure, so the filtering and names are tested.
 */

export interface ChartMarker {
  /** YYYY-MM-DD */
  x: string;
  label: string;
}

const day = (iso: string) => iso.slice(0, 10);

export function chartMarkers({
  projectId,
  releases,
  events,
  tests,
}: {
  projectId: string;
  releases: readonly ReleaseDto[];
  events: readonly LiveOpsEventDto[];
  tests: readonly ExperimentDto[];
}): ChartMarker[] {
  const out: ChartMarker[] = [];
  const add = (x: string, label: string) => {
    // One line per day: a second thing on the same day joins the first label.
    const same = out.find((m) => m.x === x);
    if (same) same.label = `${same.label} · ${label}`;
    else out.push({ x, label });
  };
  for (const r of releases) {
    if (r.releasedAt && (r.projectId === null || r.projectId === projectId)) {
      add(day(r.releasedAt), `Update: ${r.name}`);
    }
  }
  for (const e of events) {
    if (e.status === 'CANCELED') continue;
    if (e.project !== null && e.project.id !== projectId) continue;
    add(day(e.startsAt), `Event: ${e.name}`);
  }
  for (const t of tests) {
    if (t.startedAt) add(day(t.startedAt), `Test: ${t.name}`);
  }
  return out.sort((a, b) => a.x.localeCompare(b.x));
}
