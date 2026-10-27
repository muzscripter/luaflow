'use client';

import type { LiveOpsEventDto } from '@luaflow/contracts';
import { ChevronLeft, ChevronRight, Loader2, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { Dialog } from 'radix-ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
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
  const me = useMe().data?.user.id ?? '';
  const lookups = useWorkLookups();
  const { create } = useEventMutations(org.id, csrfToken);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  if (!can('liveops.manage')) return null;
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
      onCreated?.(created.id);
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((d) => [d.path, d.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : caught.body.message);
      } else {
        setError('The event was not saved. Check your connection and try again.');
      }
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        {trigger ?? (
          <Button variant="primary">
            <Plus aria-hidden />
            New event
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[6vh] left-1/2 z-50 max-h-[88vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-y-auto rounded-lg bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline">
          <form onSubmit={(event) => void onSubmit(event)} noValidate>
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <Dialog.Title className="text-base font-semibold tracking-tight">
                  New event
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-sm text-fg-3">
                  A weekend event, sale or season with dates. Add its prep tasks after.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Close">
                  <X aria-hidden />
                </Button>
              </Dialog.Close>
            </div>
            <div className="space-y-4 px-5 py-5">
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
                <Field
                  label="Ships with release"
                  htmlFor="event-release"
                  error={fieldErrors.releaseId}
                >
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
              <FormError message={error} />
            </div>
            <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
              <Dialog.Close asChild>
                <Button variant="ghost">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={create.isPending}>
                {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Create event
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const monthName = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/**
 * A month of events in the member's timezone. Each event shows on every day it covers; days list
 * up to three and count the rest. On a phone the grid gives way to the list below it.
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
    const dayStart = day.getTime();
    const dayEnd = dayStart + 86_400_000;
    return {
      date: day,
      inMonth: day.getMonth() === first.getMonth(),
      today: dayKey(day) === dayKey(now),
      events: events.filter(
        (event) =>
          event.phase !== 'canceled' &&
          Date.parse(event.startsAt) < dayEnd &&
          Date.parse(event.endsAt) > dayStart,
      ),
    };
  });
  const weeks = days.slice(35).some((day) => day.inMonth) ? 6 : 5;

  const tone = (phase: LiveOpsEventDto['phase']) =>
    phase === 'live'
      ? 'bg-brand/15 text-fg before:bg-brand'
      : phase === 'upcoming'
        ? 'bg-accent/[0.08] text-fg-2 before:bg-accent/60'
        : 'bg-surface-2/60 text-fg-3 before:bg-fg-4';

  return (
    <section
      aria-label="Calendar"
      className="hidden overflow-hidden rounded-xl bg-surface hairline shadow-panel md:block"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-fg">
            {monthName.format(first)}
          </h2>
          <span className="text-xs text-fg-3">
            {days.filter((d) => d.inMonth && d.events.length > 0).length} days with events
          </span>
        </div>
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
          <Button
            variant="ghost"
            size="sm"
            disabled={offset === 0}
            onClick={() => setOffset(0)}
          >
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
      <div className="grid grid-cols-7">
        {days.slice(0, weeks * 7).map((day, index) => (
          <div
            key={dayKey(day.date)}
            className={cn(
              'group/day min-h-28 border-line p-2 transition-colors hover:bg-surface-2/40',
              index % 7 !== 6 && 'border-r',
              index < (weeks - 1) * 7 && 'border-b',
              index % 7 >= 5 && 'bg-bg-subtle/40',
              !day.inMonth && 'bg-bg-subtle/70',
              day.today && 'bg-brand/[0.05]',
            )}
          >
            <p
              className={cn(
                'mb-1.5 inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums',
                day.today
                  ? 'bg-brand font-semibold text-white shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-brand)_22%,transparent)]'
                  : day.inMonth
                    ? 'text-fg-2'
                    : 'text-fg-4',
              )}
            >
              {day.date.getDate()}
            </p>
            <ul className="space-y-1">
              {day.events.slice(0, 3).map((event) => (
                <li key={event.id}>
                  <Link
                    href={href(`/liveops/${event.id}`)}
                    title={event.name}
                    className={cn(
                      'relative block truncate rounded-md py-1 pr-1.5 pl-3 text-2xs font-medium transition-[filter] before:absolute before:inset-y-1 before:left-1 before:w-0.5 before:rounded-full hover:brightness-125',
                      tone(event.phase),
                    )}
                  >
                    {event.name}
                  </Link>
                </li>
              ))}
              {day.events.length > 3 ? (
                <li className="px-1.5 text-2xs text-fg-3">+{day.events.length - 3} more</li>
              ) : null}
            </ul>
          </div>
        ))}
      </div>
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
