// Regenerates fixtures/*.rbxlx from src/testing/fixtures.ts. Run: pnpm --filter @luaflow/guardian fixtures
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { brokenShop, buildPlaceXml, healthyShop } from '../src/testing/index.js';

const dir = fileURLToPath(new URL('../fixtures/', import.meta.url));
const remotes = [
  { className: 'RemoteEvent', path: 'ReplicatedStorage.Remotes.AddCoins' },
  { className: 'RemoteEvent', path: 'ReplicatedStorage.Remotes.Buy' },
];
writeFileSync(`${dir}broken-shop.rbxlx`, buildPlaceXml(brokenShop, remotes));
writeFileSync(`${dir}healthy-shop.rbxlx`, buildPlaceXml(healthyShop, remotes));
