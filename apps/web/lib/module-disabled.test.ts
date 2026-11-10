import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { isModuleDisabledError, refreshModulesOnDisabled } from './module-disabled';
import { moduleKeys } from './modules';

const ORG = '01a18662-4492-748b-b2c0-3f6e432da4ad';
const off = new ApiError(403, {
  code: 'module_disabled',
  message: 'This module is turned off for this studio.',
});

function seeded() {
  const client = new QueryClient();
  client.setQueryData(moduleKeys.list(ORG), [{ id: 'market', enabled: true, updatedAt: null }]);
  client.setQueryData(['orgs', ORG, 'projects'], []);
  return client;
}

describe('module_disabled from the API', () => {
  it('is told apart from other 403s', () => {
    expect(isModuleDisabledError(off)).toBe(true);
    expect(isModuleDisabledError(new ApiError(403, { code: 'forbidden', message: 'No.' }))).toBe(
      false,
    );
    expect(isModuleDisabledError(new Error('module_disabled'))).toBe(false);
  });

  it('reloads only the module list, so the gate closes the page', () => {
    const client = seeded();
    refreshModulesOnDisabled(client, off);
    expect(client.getQueryState(moduleKeys.list(ORG))?.isInvalidated).toBe(true);
    expect(client.getQueryState(['orgs', ORG, 'projects'])?.isInvalidated).toBe(false);
  });

  it('leaves the module list alone for other errors', () => {
    const client = seeded();
    refreshModulesOnDisabled(client, new ApiError(403, { code: 'forbidden', message: 'No.' }));
    expect(client.getQueryState(moduleKeys.list(ORG))?.isInvalidated).toBe(false);
  });
});
