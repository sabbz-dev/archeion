// Builds the package: tsc emits src/ to dist/, then the page's sources
// (src/board/: HTML, CSS and browser JS read at run time) are copied next to it.
// The skill ships as skill/SKILL.md, as written; `archeion skill` fills in the
// version and the tagged ADR links when it installs it, so the build only
// checks that every link it will rewrite opens a file in this repo.
// skill/on-request.md ships as written too, and has no relative links (a test holds it).
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { packageInfo, skillLinkProblems, SKILL_SOURCE } from '../src/skill.ts';
import { readText } from '../src/config.ts';

const root = join(import.meta.dirname, '..');
const problems = skillLinkProblems(readText(SKILL_SOURCE), root, packageInfo(root));
for (const p of problems) console.error(`error   skill/SKILL.md: ${p}`);
if (problems.length > 0) process.exit(1);
rmSync(join(root, 'dist'), { recursive: true, force: true });
execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.build.json'], {
  cwd: root,
  stdio: 'inherit',
});
cpSync(join(root, 'src/board'), join(root, 'dist/board'), { recursive: true });
console.log('built dist/');
