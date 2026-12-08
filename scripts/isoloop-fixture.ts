// `node scripts/isoloop-fixture.ts <isoloop repo>`: writes the isoloop format fixture
// (test/fixtures/registry/isoloop) from isoloop's git history, read-only. The fixture is
// isoloop's registry at three points in its history, trimmed to a few concepts:
// - the 0.1.0 pre-releases (isoloop#539), the first registry with built events and state,
//   then that registry with the config 0.1.0 asks for, a step isoloop never made alone;
// - the move to 0.2.0 (isoloop#567), with state.json recorded again;
// - its registry today, which hasn't recorded state since.
// Trimming keeps the chosen concepts' rules, the ADRs they cite or that name them, and
// the public packages' manifests. It drops related links and Rules: ids to rules it left
// out. A code path a kept rule names goes in the step's `.paths` file, and the test makes
// an empty file there, since check only asks that the path exists: a real empty config
// file in this repo would be read by the tools that look for one. Run it again to move
// the fixture on; then `pnpm test -u`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

// toolchain and watchers held most of the 30 mismatches isoloop#567 fixed by hand;
// tauri is small and cites ADRs the other two don't.
const KEEP = ['toolchain', 'watchers', 'tauri'];
const POINTS: { dir: string; commit: string; record: boolean; byHand?: boolean }[] = [
  { dir: '01-isoloop-539', commit: '03a3e94', record: true },
  // Not in isoloop's history: what 0.1.0's config errors ask for ("title" is now
  // "project"; a theme is "archeion", "neutral" or "custom", so the CSS file goes), so
  // the checks after it can read #539's registry.
  { dir: '01b-config-by-hand', commit: '03a3e94', record: false, byHand: true },
  { dir: '02-isoloop-567', commit: '7724cfb', record: true },
  { dir: '03-isoloop-626', commit: '022c1e3', record: false },
];
const OUT = resolve(import.meta.dirname, '../test/fixtures/registry/isoloop');
const ADR_DIR = 'docs/adr';
const RULES = '.archeion/rules';

const repo = process.argv[2];
if (!repo) {
  console.error('usage: node scripts/isoloop-fixture.ts <isoloop repo>');
  process.exit(1);
}
const git = (...args: string[]): string =>
  execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
const show = (commit: string, path: string): string => git('show', `${commit}:${path}`);
const ls = (commit: string, path: string): string[] =>
  git('ls-tree', '-r', '--name-only', commit, '--', path).split('\n').filter(Boolean);

type Json = Record<string, unknown>;
const isRec = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;
const parse = (text: string): unknown => JSON.parse(text);
/** A file map's value for a code path: the test makes it, so the step only lists it. */
const PATH = '\0path';
const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];

/** The files of the trimmed registry at one isoloop commit, by path. */
function trim(commit: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const f of ['archeion.json', 'theme.json', 'isoloop.json'].map((n) => `.archeion/${n}`))
    if (ls(commit, f).length > 0) files.set(f, show(commit, f));
  for (const f of ['keywords.json', 'schema.json'].map((n) => `${RULES}/${n}`))
    if (ls(commit, f).length > 0) files.set(f, show(commit, f));
  const concepts = parse(show(commit, `${RULES}/concepts.json`));
  const kept = Array.isArray(concepts)
    ? concepts.filter((c) => isRec(c) && KEEP.includes(String(c['id'])))
    : [];
  files.set(`${RULES}/concepts.json`, json(kept));

  // The kept rules, and every id they answer to.
  const rules = new Map<string, Json[]>();
  for (const c of KEEP) {
    const path = `${RULES}/${c}.json`;
    if (ls(commit, path).length === 0) continue;
    const data = parse(show(commit, path));
    rules.set(path, Array.isArray(data) ? data.filter(isRec) : []);
  }
  const ids = new Set<string>();
  for (const list of rules.values())
    for (const r of list) for (const id of [String(r['id']), ...strs(r['aliases'])]) ids.add(id);

  const cited = new Set<string>();
  const code = new Set<string>();
  for (const [path, list] of rules) {
    for (const r of list) {
      if (Array.isArray(r['related']))
        r['related'] = strs(r['related']).filter((id) => ids.has(id));
      if (Array.isArray(r['related']) && r['related'].length === 0) delete r['related'];
      for (const p of strs(r['code'])) code.add(p);
      for (const e of Array.isArray(r['events']) ? r['events'] : []) {
        const m = isRec(e) ? /^adr\/(\d+)/.exec(String(e['ref'])) : null;
        if (m) cited.add(m[1]!);
      }
    }
    files.set(path, json(list));
  }

  // ADRs the kept rules cite, or whose Rules: lines name one; other ids leave the lines.
  for (const f of ls(commit, ADR_DIR)) {
    const name = f.slice(ADR_DIR.length + 1);
    const num = /^(\d+)-/.exec(name)?.[1];
    if (!num || name.includes('/')) continue;
    const md = show(commit, f);
    const named = [...md.matchAll(/^\s*Rules:(.*)$/gm)].some((m) =>
      [...m[1]!.matchAll(/`([^`]+)`/g)].some((id) => ids.has(id[1]!)),
    );
    if (!cited.has(num) && !named) continue;
    const out = md.replace(
      /^(\s*Rules:\s*(\(bears on\)\s*)?)(.*)$/gm,
      (line, head: string, _b, rest: string) => {
        const keep = [...rest.matchAll(/`([^`]+)`/g)].map((m) => m[1]!).filter((id) => ids.has(id));
        return keep.length === 0 ? '\0' : `${head}${keep.map((id) => `\`${id}\``).join(', ')}`;
      },
    );
    files.set(f, out.replace(/^\0\n/gm, ''));
  }

  // The public packages' versions, for the target checks, and the code paths.
  for (const f of ls(commit, 'packages')) {
    if (!/^packages\/[^/]+\/package\.json$/.test(f)) continue;
    const pkg = parse(show(commit, f));
    if (!isRec(pkg)) continue;
    const keep: Json = { name: pkg['name'], version: pkg['version'] };
    if (pkg['private'] === true) keep['private'] = true;
    files.set(f, json(keep));
  }
  for (const p of code) {
    const path = p.replace(/\/$/, '');
    let tree = p.endsWith('/');
    try {
      tree ||= git('cat-file', '-t', `${commit}:${path}`).trim() === 'tree';
    } catch {
      // Not in isoloop at this commit: check will say so, as it did there.
      continue;
    }
    // A folder is kept by an empty file in it, since git keeps no empty folders.
    const file = tree ? `${path}/.gitkeep` : path;
    if (!files.has(file)) files.set(file, PATH);
  }
  return files;
}

// expected.json stays: the test compares against it.
rmSync(join(OUT, 'steps'), { recursive: true, force: true });
const steps: Json[] = [];
let before = new Map<string, string>();
for (const point of POINTS) {
  const files = trim(point.commit);
  if (point.byHand) {
    const config = parse(files.get('.archeion/archeion.json') ?? '{}');
    if (isRec(config))
      files.set(
        '.archeion/archeion.json',
        json(
          Object.fromEntries(
            Object.entries(config)
              .filter(([k]) => k !== 'theme')
              .map(([k, v]) => [k === 'title' ? 'project' : k, v]),
          ),
        ),
      );
  }
  const dir = join(OUT, 'steps', point.dir);
  mkdirSync(dir, { recursive: true });
  const paths: string[] = [];
  for (const [path, text] of files) {
    if (before.get(path) === text) continue;
    if (text === PATH) {
      paths.push(path);
      continue;
    }
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  if (paths.length > 0) writeFileSync(join(dir, '.paths'), `${paths.toSorted().join('\n')}\n`);
  const gone = [...before.keys()].filter((p) => !files.has(p));
  if (gone.length > 0) writeFileSync(join(dir, '.delete'), `${gone.join('\n')}\n`);
  const date = git('show', '-s', '--format=%cs', point.commit).trim();
  steps.push({ dir: point.dir, date, ...(point.record ? { record: true } : {}) });
  before = files;
}
writeFileSync(
  join(OUT, 'fixture.json'),
  json({
    about: `isoloop's registry at isoloop#539 (Archeion 0.1.0 pre-releases; then with its config fixed by hand, as 0.1.0's errors ask), #567 (0.2.0) and #626 (today), trimmed to the ${KEEP.join(', ')} concepts by scripts/isoloop-fixture.ts.`,
    steps,
    checkpoints: steps.map((s) => s['dir']),
  }),
);
console.log(`wrote ${OUT}`);
