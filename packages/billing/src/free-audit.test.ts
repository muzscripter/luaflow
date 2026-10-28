import { describe, expect, it } from 'vitest';
import { FreeAuditService } from './free-audit.js';

describe('FreeAuditService', () => {
  it('exposes the configured allowance', () => {
    expect(
      new FreeAuditService({ allowance: 2, maxConcurrent: 2, globalDailyCap: null }).allowance,
    ).toBe(2);
    expect(
      new FreeAuditService({ allowance: 5, maxConcurrent: 1, globalDailyCap: 100 }).allowance,
    ).toBe(5);
  });
});
