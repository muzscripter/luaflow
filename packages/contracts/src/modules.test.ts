import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES, ErrorResponseSchema, HTTP_STATUS_BY_CODE } from './errors.js';
import {
  MODULE_DISABLED_MESSAGE,
  STUDIO_MODULES,
  hiddenByModules,
  moduleForGameSlug,
  moduleForStudioPath,
} from './modules.js';

describe('studio modules', () => {
  it('have unique ids and hide nothing while all are on', () => {
    const ids = STUDIO_MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    const all = hiddenByModules(
      STUDIO_MODULES.map((m) => ({ id: m.id, enabled: true, updatedAt: null })),
    );
    expect([...all.gameSlugs, ...all.studioPaths]).toEqual([]);
  });

  it('hides the menu items of modules that are off', () => {
    const hidden = hiddenByModules([
      { id: 'experiments', enabled: false, updatedAt: null },
      { id: 'market', enabled: false, updatedAt: null },
      { id: 'valuation', enabled: true, updatedAt: null },
    ]);
    expect([...hidden.gameSlugs].sort()).toEqual(['configs', 'experiments']);
    expect([...hidden.studioPaths]).toEqual(['/market']);
  });

  it('finds the module that owns a page, and none for core pages', () => {
    expect(moduleForGameSlug('experiments')?.id).toBe('experiments');
    expect(moduleForGameSlug('configs')?.id).toBe('experiments');
    expect(moduleForGameSlug('funding')?.id).toBe('campaigns');
    expect(moduleForGameSlug('checklist')?.id).toBe('playbook');
    expect(moduleForGameSlug('playbook')?.id).toBe('playbook');
    expect(moduleForGameSlug('health')).toBeUndefined();
    expect(moduleForGameSlug('')).toBeUndefined();
    expect(moduleForStudioPath('/market')?.id).toBe('market');
    expect(moduleForStudioPath('/liveops')?.id).toBe('liveops');
    expect(moduleForStudioPath('/tasks')).toBeUndefined();
  });

  it('looks up every slug and path the menus hide', () => {
    for (const m of STUDIO_MODULES) {
      for (const slug of m.gameSlugs) expect(moduleForGameSlug(slug)?.id).toBe(m.id);
      for (const path of m.studioPaths) expect(moduleForStudioPath(path)?.id).toBe(m.id);
    }
  });

  it('has a module_disabled error answered 403 with a plain message', () => {
    expect(ERROR_CODES).toContain('module_disabled');
    expect(HTTP_STATUS_BY_CODE.module_disabled).toBe(403);
    const error = new AppError('module_disabled', MODULE_DISABLED_MESSAGE);
    expect(error.message).toBe('This module is turned off for this studio.');
    const body = ErrorResponseSchema.parse({
      error: { code: error.code, message: error.message },
    });
    expect(body.error.code).toBe('module_disabled');
  });
});
