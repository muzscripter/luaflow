// Type-checks the pure modules with luau-analyze when it is installed (it is not in CI).
// init.luau needs Roblox type definitions, so check it in Studio or with luau-lsp.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULES } from './build.mjs';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'shipLua');
const analyze = process.env.LUAU_ANALYZE ?? 'luau-analyze';
const files = MODULES.map((name) => join(src, `${name}.luau`));
const result = spawnSync(analyze, files, { stdio: 'inherit' });
if (result.error) {
  console.log(`roblox-sdk typecheck: skipped (${analyze} not found)`);
} else if (result.status !== 0) {
  process.exit(result.status ?? 1);
} else {
  console.log(`roblox-sdk typecheck: ${files.length} modules ok`);
}
