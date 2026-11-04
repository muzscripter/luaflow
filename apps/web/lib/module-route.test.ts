import { describe, expect, it } from 'vitest';
import { moduleForAppPath } from './module-route';

describe('moduleForAppPath', () => {
  it('maps game pages and their sub-pages to the module', () => {
    expect(moduleForAppPath('/app/acme/experiences/p1/experiments')?.id).toBe('experiments');
    expect(moduleForAppPath('/app/acme/experiences/p1/experiments/new')?.id).toBe('experiments');
    expect(moduleForAppPath('/app/acme/experiences/p1/configs/c1')?.id).toBe('experiments');
    expect(moduleForAppPath('/app/acme/experiences/p1/valuation')?.id).toBe('valuation');
    expect(moduleForAppPath('/app/acme/experiences/p1/checklist')?.id).toBe('playbook');
  });

  it('maps studio pages and their sub-pages', () => {
    expect(moduleForAppPath('/app/acme/market')?.id).toBe('market');
    expect(moduleForAppPath('/app/acme/market/finder')?.id).toBe('market');
    expect(moduleForAppPath('/app/acme/liveops/e1')?.id).toBe('liveops');
  });

  it('leaves core pages and the Modules page alone', () => {
    expect(moduleForAppPath('/app/acme/experiences/p1')).toBeUndefined();
    expect(moduleForAppPath('/app/acme/experiences/p1/health')).toBeUndefined();
    expect(moduleForAppPath('/app/acme/modules')).toBeUndefined();
    expect(moduleForAppPath('/app/acme')).toBeUndefined();
    expect(moduleForAppPath('/market')).toBeUndefined();
  });
});
