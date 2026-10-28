import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EventNameSchema,
  EventPropertiesSchema,
  FeedbackCategorySchema,
  INGEST_KEY_PREFIX,
} from '@luaflow/contracts';
import { parseRobloxXml, runAudit } from '@luaflow/guardian';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM build script without types
import { buildModel, generatedJson, GENERATED, MODULES, readSources } from './scripts/build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) =>
  JSON.parse(readFileSync(join(here, 'tests', 'fixtures', name), 'utf8')) as {
    valid: unknown[];
    invalid: unknown[];
  };
const modules = MODULES as string[];
const files = (readSources as () => Record<string, string>)();
const model = (buildModel as () => string)();

describe('wire rules shared with the Luau validator', () => {
  const names = fixture('event-names.json');
  it.each(names.valid)('EventNameSchema accepts %j', (name) => {
    expect(EventNameSchema.safeParse(name).success).toBe(true);
  });
  it.each(names.invalid)('EventNameSchema refuses %j', (name) => {
    expect(EventNameSchema.safeParse(name).success).toBe(false);
  });

  const properties = fixture('event-properties.json');
  it.each(properties.valid.map((bag, index) => [index + 1, bag]))(
    'EventPropertiesSchema accepts bag #%i',
    (_index, bag) => {
      expect(EventPropertiesSchema.safeParse(bag).success).toBe(true);
    },
  );
  it.each(properties.invalid.map((bag, index) => [index + 1, bag]))(
    'EventPropertiesSchema refuses bag #%i',
    (_index, bag) => {
      expect(EventPropertiesSchema.safeParse(bag).success).toBe(false);
    },
  );

  const categories = fixture('feedback-categories.json');
  it.each(categories.valid)('FeedbackCategorySchema accepts %j', (category) => {
    expect(FeedbackCategorySchema.safeParse(category).success).toBe(true);
  });
  it.each(categories.invalid)('FeedbackCategorySchema refuses %j', (category) => {
    expect(FeedbackCategorySchema.safeParse(category).success).toBe(false);
  });

  it('uses the same key prefix as the API', () => {
    expect(files['ShipLua/Config.luau']).toContain(`KEY_PREFIX = "${INGEST_KEY_PREFIX}"`);
  });
});

describe('shipLua model', () => {
  it('is one ModuleScript tree holding every module', () => {
    const project = parseRobloxXml(Buffer.from(model), 'rbxmx');
    expect(project.scripts.map((s) => `${s.className} ${s.path}`).sort()).toEqual(
      ['ModuleScript ShipLua', ...modules.map((name) => `ModuleScript ShipLua.${name}`)].sort(),
    );
    const onDisk = readdirSync(join(here, 'src', 'ShipLua')).filter((f) => f.endsWith('.luau'));
    expect(onDisk.sort()).toEqual(['init.luau', ...modules.map((m) => `${m}.luau`)].sort());
    for (const source of Object.values(files)) {
      expect(model).toContain(source);
    }
  });

  it('passes the Guardian checks', () => {
    const report = runAudit(parseRobloxXml(Buffer.from(model), 'rbxmx'));
    expect(
      report.findings.map((f) => `${f.ruleId} ${f.location?.scriptPath}:${f.location?.line}`),
    ).toEqual([]);
    expect(report.ruleErrors).toEqual([]);
  });

  it('matches the copy the website serves', () => {
    expect(readFileSync(GENERATED as string, 'utf8')).toBe((generatedJson as () => string)());
  });

  it('never handles Roblox cookies or passwords and never sets ProcessReceipt', () => {
    expect(model).not.toMatch(/ROBLOSECURITY|\["Cookie"\]|password\s*=/i);
    expect(model).not.toMatch(/ProcessReceipt\s*=/);
  });
});

// Runs the Luau specs when Lune is installed (`LUNE=/path/to/lune` or on PATH).
const lune = process.env.LUNE ?? 'lune';
const hasLune = !spawnSync(lune, ['--version']).error;
describe.skipIf(!hasLune)('Luau specs (lune run tests/run.luau)', () => {
  it('pass', () => {
    const run = spawnSync(lune, ['run', 'tests/run.luau'], { cwd: here, encoding: 'utf8' });
    expect(run.stdout).toMatch(/ 0 failed/);
    expect(run.status).toBe(0);
  });
});
