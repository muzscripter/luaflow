import { readdirSync, readFileSync } from 'node:fs';
import { INSTALL_REQUIREMENTS, INSTALL_TROUBLESHOOTING, ONBOARDING_TOUR } from '@luaflow/contracts';
import { parseRobloxXml, runAudit } from '@luaflow/guardian';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM build script without types
import { buildTemplate, generatedModule, GENERATED } from './scripts/build.mjs';

describe('Studio plugin package', () => {
  const template = (buildTemplate as () => string)();

  it('packs every module in src, so no require() points at a missing script', () => {
    const project = parseRobloxXml(Buffer.from(template), 'rbxmx');
    const packed = new Set(project.scripts.map((s) => s.path.replace(/^shipLua\.?/, '')));
    const sources = readdirSync(new URL('./src', import.meta.url))
      .filter((file) => file.endsWith('.luau') && !file.endsWith('.server.luau'))
      .map((file) => file.replace(/\.luau$/, ''));
    expect(sources.filter((name) => !packed.has(name))).toEqual([]);
  });

  it('is a model with the plugin script and its modules', () => {
    const project = parseRobloxXml(Buffer.from(template), 'rbxmx');
    expect(project.scripts.map((s) => `${s.className} ${s.path}`).sort()).toEqual([
      'ModuleScript shipLua.Agent',
      'ModuleScript shipLua.AgentTeam',
      'ModuleScript shipLua.Api',
      'ModuleScript shipLua.Assistant',
      'ModuleScript shipLua.Bridge',
      'ModuleScript shipLua.Changes',
      'ModuleScript shipLua.Config',
      'ModuleScript shipLua.Funnels',
      'ModuleScript shipLua.Guide',
      'ModuleScript shipLua.Help',
      'ModuleScript shipLua.Highlight',
      'ModuleScript shipLua.Markdown',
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

  it('shows the same install help as the dashboard and docs', () => {
    for (const item of [...INSTALL_REQUIREMENTS, ...INSTALL_TROUBLESHOOTING]) {
      expect(template).toContain(JSON.stringify(item.title));
      for (const step of item.steps) expect(template).toContain(JSON.stringify(step));
    }
  });

  it('sizes the message list from the bars, not with a flex item Ui.clear would remove', () => {
    // A Fill UIFlexItem left the list 0 px tall in real Studio and every redraw cleared it,
    // so 0.16.0 to 0.17.1 drew an empty panel.
    expect(template).not.toContain('Ui.fill(body)');
    expect(template).toContain('body.Size = UDim2.new(1, 0, 1, -used)');
  });

  it('draws replies as Markdown, with thinking and tool steps as in Claudio', () => {
    const ui = readFileSync(new URL('./src/Ui.luau', import.meta.url), 'utf8');
    const assistant = readFileSync(new URL('./src/Assistant.luau', import.meta.url), 'utf8');
    // Assistant replies and Agent messages go through Markdown; the person's own text does not.
    expect(ui.match(/Ui\.markdown\((bubble|block), text\)/g)).toHaveLength(2);
    expect(assistant).toContain('display = "summarized"');
    expect(assistant).toContain('"Used " .. count .. " tools"');
    expect(assistant).toContain('pcall(self.converse, self, text)');
  });

  it('never offers funnel edits again once they are in the place', () => {
    const funnels = readFileSync(new URL('./src/Funnels.luau', import.meta.url), 'utf8');
    expect(funnels).toContain(
      'local changes = if self.applied then {} else self:selectedChanges()',
    );
    expect(funnels).toContain('self.stage = "unsaved"');
  });

  it('points playtest questions at Play and the CLI', () => {
    expect(template).toContain('`shiplua chat`');
    expect(template).toContain('/playtest');
  });

  it('never tells anyone to install with irm | iex', () => {
    // Help may name the blocked pattern ("irm … | iex"); no real command may use it.
    expect(template).not.toMatch(/irm(\s+https?:\/\/\S+\s*|\s*"\s*\.\.[^\n]*)\|\s*iex/);
  });

  it('only talks to the bridge on this computer', () => {
    expect(template).toContain('"http://127.0.0.1:"');
    const sources = template.replace(/<roblox[^>]*>/, '');
    expect(sources).not.toMatch(/http:\/\/(?!127\.0\.0\.1)/);
  });
});
