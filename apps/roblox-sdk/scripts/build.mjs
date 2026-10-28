// Packs src/ShipLua/*.luau into one Roblox model file (dist/ShipLua.rbxmx): a ModuleScript named
// ShipLua (init.luau) with one child ModuleScript per module, the same tree Rojo would build.
// Also writes apps/web/lib/generated/shiplua-sdk.json so the website can offer the sources.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const src = join(root, 'src', 'ShipLua');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

export const MODULES = [
  'Config',
  'Events',
  'Queue',
  'Transport',
  'Session',
  'Monetization',
  'Performance',
  'Errors',
  'Remote',
  'Shutdown',
  'Feedback',
];

export const GENERATED = join(root, '..', 'web', 'lib', 'generated', 'shiplua-sdk.json');
export const MODEL = join(root, 'dist', 'ShipLua.rbxmx');

export function readSources() {
  const read = (file) => readFileSync(join(src, file), 'utf8').replaceAll('\r\n', '\n');
  const files = { 'ShipLua/init.luau': read('init.luau') };
  for (const name of MODULES) {
    files[`ShipLua/${name}.luau`] = read(`${name}.luau`);
  }
  const version = /SDK_VERSION = "([^"]+)"/.exec(files['ShipLua/Config.luau'])?.[1];
  if (version !== pkg.version) {
    throw new Error(
      `Config.luau SDK_VERSION (${version}) must match package.json (${pkg.version})`,
    );
  }
  return files;
}

function item(name, source, referent, children = '') {
  if (source.includes(']]>')) {
    throw new Error(`${name} contains "]]>", which cannot go in a CDATA section`);
  }
  return `<Item class="ModuleScript" referent="RBX${referent}"><Properties><string name="Name">${name}</string><ProtectedString name="Source"><![CDATA[${source}]]></ProtectedString></Properties>${children}</Item>`;
}

export function buildModel(files = readSources()) {
  const children = MODULES.map((name, index) =>
    item(name, files[`ShipLua/${name}.luau`], index + 1),
  ).join('');
  const main = item('ShipLua', files['ShipLua/init.luau'], 0, children);
  return `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">${main}</roblox>\n`;
}

export function generatedJson(files = readSources()) {
  return `${JSON.stringify({ version: pkg.version, files }, null, 2)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = readSources();
  const model = buildModel(files);
  mkdirSync(dirname(MODEL), { recursive: true });
  writeFileSync(MODEL, model);
  mkdirSync(dirname(GENERATED), { recursive: true });
  writeFileSync(GENERATED, generatedJson(files));
  console.log(
    `shipLua SDK ${pkg.version}: ${Object.keys(files).length} modules, ${model.length} bytes`,
  );
}
