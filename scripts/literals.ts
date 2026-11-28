// The literal ban on the page's own sources (Archeion's design system): no
// colour, size, z-index or font outside the token files. Runs in CI.
import { join, relative } from 'node:path';
import { literalProblems, readSources } from '../src/literals.ts';

const root = join(import.meta.dirname, '..');
const board = join(root, 'src/board');
const problems = literalProblems(readSources(board), (p) =>
  relative(root, join(board, p)).split('\\').join('/'),
);
for (const p of problems) console.log(`error   ${p.file}: ${p.message}`);
console.log(
  problems.length === 0 ? 'literals: none found' : `literals: ${problems.length} problem(s)`,
);
if (problems.length > 0) process.exitCode = 1;
