'use client';

import type { LiveOpsEventDto } from '@luaflow/contracts';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { DialogFooter, DialogShell } from '@/components/ui/dialog';
import { useState, type FormEvent, type ReactNode } from 'react';
import { LockedAction } from '@/components/app/access-state';
import { FormError, type FormErrorValue } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { useSetupGate } from '@/components/app/setup-gate';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { friendlyError } from '@/lib/api-errors';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { useMe } from '@/lib/queries';
import { REMINDER_LABEL, fromLocalInput, toLocalInput, useEventMutations } from '@/lib/liveops';
import { useWorkLookups } from './task-parts';

function defaultStart(): Date {
  const date = new Date(Date.now() + 7 * 86_400_000);
  date.setHours(17, 0, 0, 0);
  return date;
}

export function NewEventDialog({
  trigger,
  onCreated,
}: {
  trigger?: ReactNode;
  onCreated?: (id: string) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const gate = useSetupGate();
  const me = useMe().data?.user.id ?? '';
  const lookups = useWorkLookups();
  const { create } = useEventMutations(org.id, csrfToken);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<FormErrorValue | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  if (!can('liveops.manage')) return null;
  if (gate.blocked) {
    return (
      <LockedAction label="New event" why="Turn on two-factor authentication in Settings first." />
    );
  }
  const start = defaultStart();
  const end = new Date(start.getTime() + 2 * 86_400_000);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    const startsAt = fromLocalInput(formText(form, 'startsAt'));
    const endsAt = fromLocalInput(formText(form, 'endsAt'));
    if (!startsAt || !endsAt) {
      setFieldErrors({ [startsAt ? 'endsAt' : 'startsAt']: 'Pick a date and time' });
      return;
    }
    const optional = (name: string) => formText(form, name).trim() || null;
    const reminder = formText(form, 'remindBeforeMinutes');
    try {
      const { event: created } = await create.mutateAsync({
        name: formText(form, 'name'),
        startsAt,
        endsAt,
        description: optional('description'),
        projectId: optional('projectId'),
        releaseId: optional('releaseId'),
        ownerId: optional('ownerId'),
        remindBeforeMinutes: reminder ? Number(reminder) : null,
      });
      setOpen(false);
      toast.success('Event created');
      onCreated?.(created.id);
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((d) => [d.path, d.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : friendlyError(caught));
      } else {
        setError(
          friendlyError(caught, 'The event was not saved. Check your connection and try again.'),
        );
      }
    }
  }

  return (
    <DialogShell
      open={open}
      onOpenChange={setOpen}
      trigger={
        trigger ?? (
          <Button variant="primary">
            <Plus aria-hidden />
            New event
          </Button>
        )
      }
      size="md"
      title="New event"
      description="A weekend event, sale or season with dates. Add its prep tasks after."
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate>
        <div className="mt-5 space-y-4">
          <Field label="Name" htmlFor="event-name" error={fieldErrors.name}>
            <Input
              id="event-name"
              name="name"
              required
              maxLength={100}
              autoFocus
              placeholder="Halloween weekend"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Starts" htmlFor="event-start" error={fieldErrors.startsAt}>
              <Input
                id="event-start"
                name="startsAt"
                type="datetime-local"
                defaultValue={toLocalInput(start.toISOString())}
              />
            </Field>
            <Field label="Ends" htmlFor="event-end" error={fieldErrors.endsAt}>
              <Input
                id="event-end"
                name="endsAt"
                type="datetime-local"
                defaultValue={toLocalInput(end.toISOString())}
              />
            </Field>
            <Field label="Owner" htmlFor="event-owner" error={fieldErrors.ownerId}>
              <Select key={me} id="event-owner" name="ownerId" defaultValue={me}>
                <option value="">No owner</option>
                {lookups.members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.displayName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reminder" htmlFor="event-reminder">
              <Select id="event-reminder" name="remindBeforeMinutes" defaultValue="1440">
                <option value="">No reminder</option>
                {Object.entries(REMINDER_LABEL).map(([minutes, label]) => (
                  <option key={minutes} value={minutes}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Experience" htmlFor="event-project" error={fieldErrors.projectId}>
              <Select id="event-project" name="projectId" defaultValue="">
                <option value="">Whole studio</option>
                {lookups.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Ships with update" htmlFor="event-release" error={fieldErrors.releaseId}>
              <Select id="event-release" name="releaseId" defaultValue="">
                <option value="">None</option>
                {lookups.releases
                  .filter((r) => r.status === 'PLANNED' || r.status === 'IN_PROGRESS')
                  .map((release) => (
                    <option key={release.id} value={release.id}>
                      {release.name}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          <Field label="Description" htmlFor="event-description" hint="What players get and do">
            <Textarea
              id="event-description"
              name="description"
              maxLength={5000}
              className="font-sans text-sm leading-6"
            />
          </Field>
          <FormError error={error} />
        </div>
        <DialogFooter pending={create.isPending} submitLabel="Create event" />
      </form>
    </DialogShell>
  );
}

const monthName = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** Lanes shown per week before "+N more". */
const LANES = 3;

/**
 * A month of events in the member's timezone. Each event is one bar across the days it covers,
 * cut at week edges; a week shows up to three lanes and counts the rest. On a phone the grid gives
 * way to the list.
 */
export function EventCalendar({ events }: { events: LiveOpsEventDto[] }) {
  const { href } = useOrg();
  const [offset, setOffset] = useState(0);
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const lead = (first.getDay() + 6) % 7;
  const gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - lead);
  const days = Array.from({ length: 42 }, (_, i) => {
    const day = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    return {
      date: day,
      inMonth: day.getMonth() === first.getMonth(),
      today: dayKey(day) === dayKey(now),
    };
  });
  const weekCount = days.slice(35).some((day) => day.inMonth) ? 6 : 5;
  const shown = events.filter((event) => event.phase !== 'canceled');

  const weeks = Array.from({ length: weekCount }, (_, w) => {
    const cells = days.slice(w * 7, w * 7 + 7);
    const weekStart = cells[0]!.date.getTime();
    const dayStart = (i: number) => cells[i]!.date.getTime();
    const weekEnd = new Date(
      cells[6]!.date.getFullYear(),
      cells[6]!.date.getMonth(),
      cells[6]!.date.getDate() + 1,
    ).getTime();
    // Segments of events inside this week, longest first so long bars keep the top lanes.
    const segments = shown
      .filter((e) => Date.parse(e.startsAt) < weekEnd && Date.parse(e.endsAt) > weekStart)
      .map((event) => {
        const s = Date.parse(event.startsAt);
        const e = Date.parse(event.endsAt);
        let from = 0;
        while (from < 6 && dayStart(from + 1) <= s) from += 1;
        let to = 6;
        while (to > from && dayStart(to) >= e) to -= 1;
        return { event, from, to, clipStart: s < weekStart, clipEnd: e > weekEnd };
      })
      .sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from);
    const lanes: { from: number; to: number }[][] = [];
    const placed: ((typeof segments)[number] & { lane: number })[] = [];
    const hidden = Array.from({ length: 7 }, () => 0);
    for (const seg of segments) {
      let lane = lanes.findIndex((used) => used.every((u) => seg.to < u.from || seg.from > u.to));
      if (lane === -1) {
        lane = lanes.length;
        lanes.push([]);
      }
      if (lane >= LANES) {
        for (let d = seg.from; d <= seg.to; d += 1) hidden[d] = (hidden[d] ?? 0) + 1;
        continue;
      }
      lanes[lane]!.push(seg);
      placed.push({ ...seg, lane });
    }
    return { cells, placed, hidden };
  });

  const tone = (phase: LiveOpsEventDto['phase']) =>
    phase === 'live'
      ? 'bg-brand/20 text-fg border-brand/50'
      : phase === 'upcoming'
        ? 'bg-accent/[0.1] text-fg-2 border-accent/40'
        : 'bg-surface-2/70 text-fg-3 border-line-strong';

  return (
    <section
      aria-label="Calendar"
      className="hidden overflow-hidden rounded-xl bg-surface hairline shadow-panel md:block"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-fg">
          {monthName.format(first)}
        </h2>
        <div className="flex items-center gap-1 rounded-md bg-surface-2 p-0.5 hairline">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Previous month"
            onClick={() => setOffset((value) => value - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="ghost" size="sm" disabled={offset === 0} onClick={() => setOffset(0)}>
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Next month"
            onClick={() => setOffset((value) => value + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-y border-line bg-bg-subtle/60 text-2xs font-medium tracking-wide text-fg-3 uppercase">
        {WEEKDAYS.map((name, index) => (
          <div key={name} className={cn('px-3 py-2', index >= 5 && 'text-fg-4')}>
            {name}
          </div>
        ))}
      </div>
      {weeks.map((week, w) => (
        <div
          key={w}
          className={cn('relative min-h-24', w < weekCount - 1 && 'border-b border-line')}
        >
          <div className="absolute inset-0 grid grid-cols-7" aria-hidden>
            {week.cells.map((day, index) => (
              <div
                key={dayKey(day.date)}
                className={cn(
                  'border-line p-1.5',
                  index !== 6 && 'border-r',
                  !day.inMonth && 'bg-bg-subtle/60',
                  day.today && 'bg-brand/[0.05]',
                )}
              >
                <span
                  className={cn(
                    'inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums',
                    day.today
                      ? 'bg-brand font-semibold text-white'
                      : day.inMonth
                        ? 'text-fg-2'
                        : 'text-fg-4',
                  )}
                >
                  {day.date.getDate()}
                </span>
              </div>
            ))}
          </div>
          <ul
            className="relative grid grid-cols-7 gap-y-1 px-1 pt-9 pb-2"
            style={{ gridTemplateRows: `repeat(${LANES}, 1.5rem) auto` }}
          >
            {week.placed.map((seg) => (
              <li
                key={seg.event.id}
                style={{ gridColumn: `${seg.from + 1} / ${seg.to + 2}`, gridRow: seg.lane + 1 }}
                className="min-w-0 px-0.5"
              >
                <Link
                  href={href(`/liveops/${seg.event.id}`)}
                  title={seg.event.name}
                  className={cn(
                    'block h-6 truncate border px-2 text-2xs leading-[22px] font-medium transition-[filter] hover:brightness-125',
                    seg.clipStart ? 'rounded-l-none border-l-0' : 'rounded-l-md',
                    seg.clipEnd ? 'rounded-r-none border-r-0' : 'rounded-r-md',
                    tone(seg.event.phase),
                  )}
                >
                  {seg.event.name}
                </Link>
              </li>
            ))}
            {week.hidden.map((count, d) =>
              count > 0 ? (
                <li
                  key={`more-${d}`}
                  style={{ gridColumn: d + 1, gridRow: LANES + 1 }}
                  className="px-2 text-2xs text-fg-3"
                >
                  +{count} more
                </li>
              ) : null,
            )}
          </ul>
        </div>
      ))}
      <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-2xs text-fg-3">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-brand" /> Live
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-accent/60" /> Upcoming
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-fg-4" /> Ended
        </span>
      </div>
    </section>
  );
}
