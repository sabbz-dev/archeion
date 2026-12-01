// `pnpm fixture:large <dir>`: writes the large fixture (src/fixture.ts) into <dir>,
// a folder of its own, so `pnpm dev --root <dir>/.archeion` shows the page at scale.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeLargeFixture } from '../src/fixture.ts';

const arg = process.argv[2];
if (!arg) {
  console.error('usage: pnpm fixture:large <dir>');
  process.exit(1);
}
const dir = resolve(arg);
if (existsSync(dir) && readdirSync(dir).length > 0) {
  console.error(`${dir} isn't empty: pick a new folder`);
  process.exit(1);
}
const rules = writeLargeFixture(dir);
// A repo of its own, so Archeion reads it as the repo and not the one around it.
execFileSync('git', ['init', '-q'], { cwd: dir });
console.log(`wrote ${rules} rules to ${dir}`);
console.log(`see it: pnpm dev --root ${dir}/.archeion`);
