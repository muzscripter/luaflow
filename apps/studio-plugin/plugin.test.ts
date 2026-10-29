import { readdirSync, readFileSync } from 'node:fs';
import { ONBOARDING_TOUR } from '@luaflow/contracts';
import { parseRobloxXml, runAudit } from '@luaflow/guardian';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM build script without types
import { buildTemplate, generatedModule, GENERATED } from './scripts/build.mjs';

describe('Studio plugin package', () => {
  const template = (buildTemplate as () => string)();

  it('is a model with the plugin script and its modules', () => {
    const project = parseRobloxXml(Buffer.from(template), 'rbxmx');
    expect(project.scripts.map((s) => `${s.className} ${s.path}`).sort()).toEqual([
      'ModuleScript shipLua.Agent',
      'ModuleScript shipLua.Api',
      'ModuleScript shipLua.Assistant',
      'ModuleScript shipLua.Bridge',
      'ModuleScript shipLua.Changes',
      'ModuleScript shipLua.Config',
      'ModuleScript shipLua.Funnels',
      'ModuleScript shipLua.Guide',
      'ModuleScript shipLua.PlaceTools',
      'ModuleScript shipLua.Sdk',
      'ModuleScript shipLua.Snapshot',
      'ModuleScript shipLua.Tests',
      'ModuleScript shipLua.Tour',
      'ModuleScript shipLua.Ui',
      'Script shipLua',
    ]);
    expect(template).toContain('__SHIPLUA_API_BASE__');
    expect(template).toContain('__SHIPLUA_SITE_BASE__');
    expect(template).not.toContain('__SHIPLUA_VERSION__');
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

  it('says shipLua, points at shiplua.com and never at the old hosts', () => {
    expect(template).not.toMatch(/LuaFlow|luaflow|onrender\.com/);
    expect(template).toContain('"https://shiplua.com"');
    expect(template).not.toMatch(/"[^"]*\bShipLua\b[^"]*(panel|plugin|is out)/);
  });

  it('keeps the assistant key local: sent only to Anthropic, never to shipLua', () => {
    expect(template).toContain('"https://api.anthropic.com/v1/messages"');
    const assistant = template.slice(template.indexOf('<string name="Name">Assistant</string>'));
    expect(assistant.slice(0, assistant.indexOf('</Item>'))).not.toMatch(/api:request|apiBase/);
  });

  it('shows the same tour as the dashboard', () => {
    for (const slide of ONBOARDING_TOUR) {
      expect(template).toContain(JSON.stringify(slide.title));
      expect(template).toContain(JSON.stringify(slide.body));
    }
  });

  it('starts or stops an A/B test only from the panel button, never from an AI tool', () => {
    const dir = new URL('./src/', import.meta.url);
    const callers = readdirSync(dir).filter((file) =>
      /\/transition"|:transition\(/.test(readFileSync(new URL(file, dir), 'utf8')),
    );
    expect(callers).toEqual(['Tests.luau']);
  });

  it('never calls a variant significant while the results are still collecting', () => {
    const tests = readFileSync(new URL('./src/Tests.luau', import.meta.url), 'utf8');
    const early = tests.indexOf('elseif tooEarly then');
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(tests.indexOf('" · significant"'));
  });

  it('only talks to the bridge on this computer', () => {
    expect(template).toContain('"http://127.0.0.1:"');
    const sources = template.replace(/<roblox[^>]*>/, '');
    expect(sources).not.toMatch(/http:\/\/(?!127\.0\.0\.1)/);
  });
});
