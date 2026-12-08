// Writes the JSON Schemas (ADR 0011, decision 4) to schema/v<format>/, from the code's
// own constants (src/schema.ts), then formats them as the rest of the repo is. A test
// fails when the committed files differ from what this writes: run `pnpm schemas`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA_DIR, schemas, schemaText } from '../src/schema.ts';

const root = join(import.meta.dirname, '..');
const dir = join(root, SCHEMA_DIR);
mkdirSync(dir, { recursive: true });
const all = schemas();
for (const name of readdirSync(dir)) if (!(name in all)) rmSync(join(dir, name));
const paths = Object.entries(all).map(([name, s]) => {
  const path = join(dir, name);
  writeFileSync(path, schemaText(s));
  return path;
});
execFileSync(join(root, 'node_modules/.bin/oxfmt'), paths, { cwd: root, stdio: 'inherit' });
console.log(`wrote ${paths.length} schemas to ${SCHEMA_DIR}/`);
