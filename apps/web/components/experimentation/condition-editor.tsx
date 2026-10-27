'use client';

import { EVENT_CATEGORIES, type EventCategory, type SegmentNode } from '@luaflow/contracts';
import { ArrowDown, ArrowUp, Brackets, ListPlus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import {
  addNode,
  canAddGroup,
  defaultCondition,
  defaultEventCondition,
  FIELD_META,
  FIELD_OPTIONS,
  fromDisplayNumber,
  MAX_CONDITIONS_PER_GROUP,
  MAX_GROUP_DEPTH,
  moveNode,
  OPERATOR_LABEL,
  OPERATORS_BY_KIND,
  PLATFORMS,
  removeNode,
  setGroupOp,
  toDisplayNumber,
  updateNode,
  withOperator,
  type EventCondition,
  type FieldCondition,
  type GroupNode,
  type Operator,
  type Path,
} from '@/lib/experimentation-tree';
import { CATEGORY_LABEL } from '@/lib/sdk-setup';

/**
 * Nested AND/OR builder for a segment definition. The parent owns the tree; every edit goes
 * through the immutable helpers in lib/experimentation-tree and comes back via `onChange`.
 */
export function ConditionEditor({
  root,
  onChange,
  disabled,
}: {
  root: GroupNode;
  onChange: (next: GroupNode) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="sr-only">Conditions</legend>
      <GroupEditor root={root} path={[]} group={root} onChange={onChange} />
    </fieldset>
  );
}

const idFor = (path: Path, part: string) => `seg-${path.join('-') || 'root'}-${part}`;

function GroupEditor({
  root,
  path,
  group,
  onChange,
}: {
  root: GroupNode;
  path: Path;
  group: GroupNode;
  onChange: (next: GroupNode) => void;
}) {
  const isRoot = path.length === 0;
  const full = group.conditions.length >= MAX_CONDITIONS_PER_GROUP;
  const groupAllowed = canAddGroup(root, path);
  const joiner = group.op === 'and' ? 'And' : 'Or';
  const opId = idFor(path, 'op');

  return (
    <div className={cn('min-w-0', !isRoot && 'rounded-md bg-bg-subtle p-2 hairline sm:p-3')}>
      <div className="flex flex-wrap items-center gap-2 text-sm text-fg-2">
        <span>{isRoot ? 'Players who match' : ''}</span>
        <label htmlFor={opId} className="sr-only">
          {isRoot ? 'Match all or any conditions' : 'Group matches all or any'}
        </label>
        <Select
          id={opId}
          value={group.op}
          onChange={(event) =>
            onChange(setGroupOp(root, path, event.target.value === 'or' ? 'or' : 'and'))
          }
          className="w-24"
        >
          <option value="and">All</option>
          <option value="or">Any</option>
        </Select>
        <span>of the following are true</span>
      </div>

      {group.conditions.length === 0 ? (
        <p className="mt-3 rounded-md px-3 py-3 text-sm text-fg-3 hairline">
          No conditions yet. Add one below; a segment needs at least one.
        </p>
      ) : (
        <ol className="@container mt-3 space-y-2">
          {group.conditions.map((node, index) => {
            const childPath = [...path, index];
            return (
              <li
                key={childPath.join('-')}
                className="flex min-w-0 flex-col gap-1 @md:flex-row @md:gap-2"
              >
                {/* On narrow rows the joiner and the row actions share a line above the row. */}
                <div className="flex items-center justify-between gap-2 @md:contents">
                  <span className="text-xs text-fg-3 @md:w-10 @md:shrink-0 @md:pt-2 @md:text-right">
                    {index === 0 ? 'Where' : joiner}
                  </span>
                  <div className="flex shrink-0 gap-0.5 @md:order-last @md:flex-col @2xl:flex-row">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Move up"
                      disabled={index === 0}
                      onClick={() => onChange(moveNode(root, childPath, -1))}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Move down"
                      disabled={index === group.conditions.length - 1}
                      onClick={() => onChange(moveNode(root, childPath, 1))}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={node.type === 'group' ? 'Remove group' : 'Remove condition'}
                      onClick={() => onChange(removeNode(root, childPath))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  {node.type === 'group' ? (
                    <GroupEditor root={root} path={childPath} group={node} onChange={onChange} />
                  ) : (
                    <LeafEditor
                      node={node}
                      path={childPath}
                      onChange={(next) => onChange(updateNode(root, childPath, () => next))}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={full}
          onClick={() => onChange(addNode(root, path, defaultCondition()))}
        >
          <Plus aria-hidden />
          Condition
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={full}
          onClick={() => onChange(addNode(root, path, defaultEventCondition()))}
        >
          <ListPlus aria-hidden />
          Did event
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!groupAllowed}
          title={
            groupAllowed ? undefined : `Groups can be nested at most ${MAX_GROUP_DEPTH} levels deep`
          }
          onClick={() =>
            onChange(
              addNode(root, path, {
                type: 'group',
                op: group.op === 'and' ? 'or' : 'and',
                conditions: [defaultCondition()],
              }),
            )
          }
        >
          <Brackets aria-hidden />
          Group
        </Button>
      </div>
    </div>
  );
}

function LeafEditor({
  node,
  path,
  onChange,
}: {
  node: Exclude<SegmentNode, { type: 'group' }>;
  path: Path;
  onChange: (next: SegmentNode) => void;
}) {
  return node.type === 'event' ? (
    <EventRow node={node} path={path} onChange={onChange} />
  ) : (
    <ConditionRow node={node} path={path} onChange={onChange} />
  );
}

function ConditionRow({
  node,
  path,
  onChange,
}: {
  node: FieldCondition;
  path: Path;
  onChange: (next: SegmentNode) => void;
}) {
  const meta = FIELD_META[node.field];
  const operators = OPERATORS_BY_KIND[meta.kind];
  const fieldId = idFor(path, 'field');
  const opId = idFor(path, 'operator');
  const valueId = idFor(path, 'value');
  return (
    <div className="grid min-w-0 gap-2 rounded-md bg-surface p-2 hairline @lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <div>
        <label htmlFor={fieldId} className="sr-only">
          Player property
        </label>
        <Select
          id={fieldId}
          value={node.field}
          onChange={(event) =>
            onChange(defaultCondition(event.target.value as FieldCondition['field']))
          }
        >
          {FIELD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <label htmlFor={opId} className="sr-only">
          Comparison
        </label>
        <Select
          id={opId}
          value={node.operator}
          onChange={(event) => onChange(withOperator(node, event.target.value as Operator))}
        >
          {operators.map((operator) => (
            <option key={operator} value={operator}>
              {OPERATOR_LABEL[operator]}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <label htmlFor={valueId} className="sr-only">
          Value for {meta.label}
        </label>
        <ValueInput id={valueId} node={node} onChange={onChange} />
        {meta.hint ? <p className="mt-1 text-2xs text-fg-3">{meta.hint}</p> : null}
      </div>
    </div>
  );
}

function ValueInput({
  id,
  node,
  onChange,
}: {
  id: string;
  node: FieldCondition;
  onChange: (next: SegmentNode) => void;
}) {
  const meta = FIELD_META[node.field];
  const value = node.value;
  if (meta.kind === 'boolean') {
    return (
      <Select
        id={id}
        value={value === false ? 'false' : 'true'}
        onChange={(event) => onChange({ ...node, value: event.target.value === 'true' })}
      >
        <option value="true">Yes</option>
        <option value="false">No</option>
      </Select>
    );
  }
  if (meta.kind === 'number') {
    const shown = typeof value === 'number' ? toDisplayNumber(node.field, value) : '';
    return (
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          value={Number.isFinite(shown) ? shown : ''}
          onChange={(event) => {
            const parsed = event.target.value === '' ? Number.NaN : Number(event.target.value);
            onChange({ ...node, value: fromDisplayNumber(node.field, parsed) });
          }}
          aria-invalid={typeof value !== 'number' || !Number.isFinite(value)}
        />
        {meta.unit ? <span className="shrink-0 text-xs text-fg-3">{meta.unit}</span> : null}
      </div>
    );
  }
  if (Array.isArray(value)) {
    if (meta.kind === 'platform') {
      return (
        <div id={id} role="group" className="flex flex-wrap gap-1.5">
          {PLATFORMS.map((platform) => {
            const on = value.includes(platform);
            return (
              <label
                key={platform}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs capitalize hairline',
                  on ? 'bg-surface-3 text-fg' : 'text-fg-3 hover:text-fg',
                )}
              >
                <input
                  type="checkbox"
                  checked={on}
                  className="accent-[var(--color-accent)]"
                  onChange={() =>
                    onChange({
                      ...node,
                      value: on
                        ? value.filter((v) => v !== platform && v !== '')
                        : [...value.filter((v) => v !== ''), platform],
                    })
                  }
                />
                {platform}
              </label>
            );
          })}
        </div>
      );
    }
    return (
      <Input
        id={id}
        value={value.join(',')}
        placeholder={meta.kind === 'country' ? 'US, BR, DE' : '1.4.0, 1.4.1'}
        onChange={(event) => {
          const text =
            meta.kind === 'country' ? event.target.value.toUpperCase() : event.target.value;
          onChange({ ...node, value: text.split(',') });
        }}
      />
    );
  }
  if (meta.kind === 'platform') {
    return (
      <Select
        id={id}
        value={typeof value === 'string' ? value : 'mobile'}
        onChange={(event) => onChange({ ...node, value: event.target.value })}
        className="capitalize"
      >
        {PLATFORMS.map((platform) => (
          <option key={platform} value={platform}>
            {platform}
          </option>
        ))}
      </Select>
    );
  }
  return (
    <Input
      id={id}
      value={typeof value === 'string' ? value : ''}
      maxLength={40}
      placeholder="1.4.2"
      onChange={(event) => onChange({ ...node, value: event.target.value })}
    />
  );
}

function EventRow({
  node,
  path,
  onChange,
}: {
  node: EventCondition;
  path: Path;
  onChange: (next: SegmentNode) => void;
}) {
  const id = (part: string) => idFor(path, part);
  const toInt = (text: string) => (text === '' ? Number.NaN : Math.round(Number(text)));
  return (
    <div className="grid min-w-0 gap-2 rounded-md bg-surface p-2 hairline">
      <div className="grid gap-2 @lg:grid-cols-[minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.3fr)]">
        <div>
          <label htmlFor={id('did')} className="sr-only">
            Did or did not
          </label>
          <Select
            id={id('did')}
            value={node.operator}
            onChange={(event) =>
              onChange({ ...node, operator: event.target.value === 'did_not' ? 'did_not' : 'did' })
            }
          >
            <option value="did">Did event</option>
            <option value="did_not">Did not do event</option>
          </Select>
        </div>
        <div>
          <label htmlFor={id('category')} className="sr-only">
            Event category
          </label>
          <Select
            id={id('category')}
            value={node.category}
            onChange={(event) =>
              onChange({ ...node, category: event.target.value as EventCategory })
            }
          >
            {EVENT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABEL[category]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor={id('name')} className="sr-only">
            Event name
          </label>
          <Input
            id={id('name')}
            value={node.name}
            maxLength={160}
            placeholder="Tutorial:Complete or World2:*"
            aria-invalid={!node.name.trim()}
            onChange={(event) => onChange({ ...node, name: event.target.value })}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
        <label htmlFor={id('count')}>at least</label>
        <Input
          id={id('count')}
          type="number"
          min={1}
          max={10_000}
          className="w-20"
          value={Number.isFinite(node.minCount) ? node.minCount : ''}
          onChange={(event) => onChange({ ...node, minCount: toInt(event.target.value) })}
        />
        <label htmlFor={id('days')}>times in the last</label>
        <Input
          id={id('days')}
          type="number"
          min={1}
          max={90}
          className="w-20"
          value={Number.isFinite(node.withinDays) ? node.withinDays : ''}
          onChange={(event) => onChange({ ...node, withinDays: toInt(event.target.value) })}
        />
        <span>days</span>
      </div>
      {node.operator === 'did_not' ? (
        <p className="text-2xs text-fg-3">
          Matches players who did it fewer than{' '}
          {Number.isFinite(node.minCount) ? node.minCount : 'N'} times, including never.
        </p>
      ) : null}
    </div>
  );
}
