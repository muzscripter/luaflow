'use client';

import {
  EVENT_CATEGORIES,
  type AnalyticsEnvironmentDto,
  type EventCategory,
  type LiveEventDto,
} from '@luaflow/contracts';
import { Pause, Play, Radio } from 'lucide-react';
import { Fragment, useDeferredValue, useId, useState } from 'react';
import { ControlField, ControlsRow } from '@/components/analytics/date-range-select';
import { PillGroup } from '@/components/analytics/pill-group';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { StatusDot } from '@/components/ui/misc';
import { formatDateTime } from '@/lib/format';
import { ENVIRONMENT_OPTIONS, useLiveEvents } from '@/lib/analytics';

const timeOnly = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'UTC',
});

/**
 * The live event debugger: the newest events the SDK sent, polled every 5 seconds. Defaults to
 * Test events so a developer sees their own Studio play-test without live traffic in the way.
 */
export function LiveEvents({ projectId }: { projectId: string }) {
  const { org } = useOrg();
  const id = useId();
  const [environment, setEnvironment] = useState<AnalyticsEnvironmentDto>('TEST');
  const [category, setCategory] = useState<EventCategory | ''>('');
  const [name, setName] = useState('');
  const [build, setBuild] = useState('');
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const deferredName = useDeferredValue(name.trim());
  const deferredBuild = useDeferredValue(build.trim());
  const filters = {
    environment,
    ...(category ? { category } : {}),
    ...(deferredName ? { name: deferredName } : {}),
    ...(deferredBuild ? { build: deferredBuild } : {}),
    limit: 100,
  };
  const events = useLiveEvents(org.id, projectId, filters, paused);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ControlsRow>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-fg-2">Environment</span>
            <PillGroup
              label="Environment"
              options={ENVIRONMENT_OPTIONS}
              value={environment}
              onChange={setEnvironment}
            />
          </div>
          <ControlField label="Category" htmlFor={`${id}-cat`} className="w-36">
            <Select
              id={`${id}-cat`}
              value={category}
              onChange={(event) => setCategory(event.target.value as EventCategory | '')}
            >
              <option value="">All categories</option>
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </ControlField>
          <ControlField label="Event name starts with" htmlFor={`${id}-name`} className="w-44">
            <Input
              id={`${id}-name`}
              value={name}
              placeholder="Shop:Open"
              maxLength={160}
              onChange={(event) => setName(event.target.value)}
            />
          </ControlField>
          <ControlField label="Build" htmlFor={`${id}-build`} className="w-28">
            <Input
              id={`${id}-build`}
              value={build}
              placeholder="1.4.2"
              maxLength={40}
              onChange={(event) => setBuild(event.target.value)}
            />
          </ControlField>
        </ControlsRow>
        <div className="flex items-center gap-3 text-xs text-fg-3">
          <span className="flex items-center gap-1.5" aria-live="polite">
            <StatusDot tone={paused ? 'idle' : 'ok'} pulse={!paused} />
            {paused ? 'Paused' : 'Polling every 5 s'}
          </span>
          <Button size="sm" variant="secondary" onClick={() => setPaused((v) => !v)}>
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            {paused ? 'Resume' : 'Pause'}
          </Button>
        </div>
      </div>
      <QueryState
        query={events}
        loading={<LoadingState label="Loading events…" />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(items) =>
          items.length === 0 ? (
            <EmptyState
              icon={Radio}
              title={`No ${environment === 'TEST' ? 'test' : 'live'} events yet`}
            >
              {environment === 'TEST'
                ? 'Play-test in Studio with a Test ingest key and events appear here within seconds.'
                : 'Nothing matching these filters has arrived from live servers recently.'}
            </EmptyState>
          ) : (
            <div className="relative overflow-x-auto rounded-lg bg-surface hairline">
              <table className="w-full min-w-[720px] text-xs">
                <thead>
                  <tr className="text-left text-fg-3">
                    <th className="px-3 py-2 font-normal">Time (UTC)</th>
                    <th className="px-3 py-2 font-normal">Category</th>
                    <th className="px-3 py-2 font-normal">Name</th>
                    <th className="px-3 py-2 font-normal">Player</th>
                    <th className="px-3 py-2 text-right font-normal">Value</th>
                    <th className="px-3 py-2 font-normal">Build</th>
                    <th className="px-3 py-2 font-normal">Platform</th>
                    <th className="px-3 py-2 font-normal">
                      <span className="sr-only">Properties</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((event) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      open={open === event.id}
                      onToggle={() => setOpen((v) => (v === event.id ? null : event.id))}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </QueryState>
    </div>
  );
}

function EventRow({
  event,
  open,
  onToggle,
}: {
  event: LiveEventDto;
  open: boolean;
  onToggle: () => void;
}) {
  const hasProps = event.properties && Object.keys(event.properties).length > 0;
  return (
    <Fragment>
      <tr className="border-t border-line hover:bg-surface-2">
        <td
          className="px-3 py-1.5 whitespace-nowrap text-fg-2 tabular-nums"
          title={formatDateTime(event.occurredAt)}
        >
          {timeOnly.format(new Date(event.occurredAt))}
        </td>
        <td className="px-3 py-1.5 text-fg-2">{event.category}</td>
        <td className="max-w-64 truncate px-3 py-1.5 font-mono text-[11px] text-fg">
          {event.name}
        </td>
        <td className="px-3 py-1.5 font-mono text-[11px] text-fg-2">{event.player ?? '—'}</td>
        <td className="px-3 py-1.5 text-right text-fg tabular-nums">
          {event.value === null
            ? '—'
            : `${event.value}${event.currency ? ` ${event.currency}` : ''}`}
        </td>
        <td className="px-3 py-1.5 text-fg-2">{event.build ?? '—'}</td>
        <td className="px-3 py-1.5 text-fg-2">{event.platform ?? '—'}</td>
        <td className="px-3 py-1.5 text-right">
          {hasProps ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={open}
              className="text-2xs text-fg-3 underline-offset-2 hover:text-fg hover:underline"
            >
              {open ? 'Hide' : 'Properties'}
            </button>
          ) : null}
        </td>
      </tr>
      {open && hasProps ? (
        <tr className="bg-bg-subtle">
          <td colSpan={8} className="px-3 py-2">
            {/* Shown as text: event properties come from game servers and are never trusted. */}
            <pre className="overflow-x-auto font-mono text-[11px] whitespace-pre-wrap text-fg-2">
              {JSON.stringify(event.properties, null, 2)}
            </pre>
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}
