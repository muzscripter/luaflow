import { readFileSync } from 'node:fs';
import { parseRobloxXml, runAudit } from '@luaflow/guardian';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM build script without types
import { buildTemplate, generatedModule, GENERATED } from './scripts/build.mjs';

describe('Studio plugin package', () => {
  const template = (buildTemplate as () => string)();

  it('is a model with the plugin script and its modules', () => {
    const project = parseRobloxXml(Buffer.from(template), 'rbxmx');
    expect(project.scripts.map((s) => `${s.className} ${s.path}`).sort()).toEqual([
      'ModuleScript ShipLua.Api',
      'ModuleScript ShipLua.Config',
      'ModuleScript ShipLua.Snapshot',
      'ModuleScript ShipLua.Ui',
      'Script ShipLua',
    ]);
    expect(template).toContain('__LUAFLOW_API_BASE__');
    expect(template).toContain('__LUAFLOW_SITE_BASE__');
    expect(template).not.toContain('__LUAFLOW_VERSION__');
  });

  it('passes its own checks', () => {
    const report = runAudit(parseRobloxXml(Buffer.from(template), 'rbxmx'));
    expect(
      report.findings.map((f) => `${f.ruleId} ${f.location?.scriptPath}:${f.location?.line}`),
    ).toEqual([]);
    expect(report.ruleErrors).toEqual([]);
  });

  it('matches the copy the website serves', () => {
    expect(readFileSync(GENERATED as string, 'utf8')).toBe(
      (generatedModule as (t: string) => string)(template),
    );
  });

  it('never stores or sends a Roblox cookie or password', () => {
    expect(template).not.toMatch(/ROBLOSECURITY|headers\.Cookie|\["Cookie"\]|password\s*=/i);
  });
});
