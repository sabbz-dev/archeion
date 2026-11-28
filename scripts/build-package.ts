// Builds the package: tsc emits src/ to dist/, then the page's sources
// (src/board/: HTML, CSS and browser JS read at run time) are copied next to it.
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
rmSync(join(root, 'dist'), { recursive: true, force: true });
execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.build.json'], {
  cwd: root,
  stdio: 'inherit',
});
cpSync(join(root, 'src/board'), join(root, 'dist/board'), { recursive: true });
console.log('built dist/');
