import { describe, expect, it } from 'vitest';
import { brainSearch, brainTab, operationsTarget } from './brain-tabs';

describe('brainTab', () => {
  it('opens Ask by default and for unknown names', () => {
    expect(brainTab(null)).toBe('ask');
    expect(brainTab('nope')).toBe('ask');
  });

  it('keeps old tab names working', () => {
    expect(brainTab('chat')).toBe('ask');
    expect(brainTab('agents')).toBe('specialists');
    expect(brainTab('scheduled')).toBe('monitoring');
    expect(brainTab('library')).toBe('library');
  });
});

describe('brainSearch', () => {
  it('leaves Ask without a tab and keeps the open run or chat', () => {
    expect(brainSearch('ask')).toBe('');
    expect(brainSearch('ask', { c: 'c1' })).toBe('?c=c1');
    expect(brainSearch('runs', { run: 'r1' })).toBe('?tab=runs&run=r1');
    expect(brainSearch('monitoring', { run: 'r1' })).toBe('?tab=monitoring');
  });
});

describe('operationsTarget', () => {
  it('sends each old Agents and approvals tab to the matching Brain tab', () => {
    expect(operationsTarget({})).toBe('/ai?tab=specialists');
    expect(operationsTarget({ tab: 'agents' })).toBe('/ai?tab=specialists');
    expect(operationsTarget({ tab: 'scheduled' })).toBe('/ai?tab=monitoring');
    expect(operationsTarget({ tab: 'runs', run: 'r1' })).toBe('/ai?tab=runs&run=r1');
    expect(operationsTarget({ tab: 'approvals' })).toBe('/ai?tab=approvals');
    expect(operationsTarget({ tab: 'chat', c: 'c1' })).toBe('/ai?c=c1');
    expect(operationsTarget({ tab: 'ask' })).toBe('/ai');
    expect(operationsTarget({ tab: 'unknown' })).toBe('/ai?tab=specialists');
    expect(operationsTarget({ tab: ['runs', 'agents'] })).toBe('/ai?tab=runs');
  });
});
