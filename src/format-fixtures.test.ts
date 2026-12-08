// The format fixtures (ADR 0011, amended: Q135, Q144). Each folder under
// test/fixtures/registry is a git repo written as steps: `fixture.json` lists the
// commits in order, and `steps/<dir>/` holds the files each one writes, a `.delete` file
// listing the paths it deletes, and a `.paths` file listing paths that only need to exist
// (made empty; a folder's path ends in `/.gitkeep`). The test builds
// each repo, then records three things per checkpoint in `expected.json`:
// - `check`: the problem ids `archeion check --json` reports, with the README rebuilt;
// - `migrate`: what `migrate --dry-run --json` applies and leaves to do;
// - `afterMigrate`: the ids after a real `migrate`, plus the fixture's `recipe/` (what
//   `/archeion update` would write for the to-do), and whether format 1 accepts it.
// A fixture that format 1 accepted and that now fails a format check is a format bump.
// Run `pnpm test -u` to write expected.json after a change that's meant.

import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { CHECK_IDS, isCheckId } from './ids.ts';

const DIR = join(import.meta.dirname, '../test/fixtures/registry');
const HOME = '.archeion';
const CONFIG = `${HOME}/archeion.json`;
/** The file in a step that lists the paths the commit deletes, one per line. */
const DELETE = '.delete';
/** The file in a step that lists paths the commit makes as empty files, one per line. */
const PATHS = '.paths';
const lines = (path: string): string[] =>
  existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];

interface Step {
  /** The folder under steps/, and the commit's message. */
  dir: string;
  /** The commit's date, YYYY-MM-DD. */
  date: string;
  /** After this commit, write state.json naming it and commit that, as `check --record` would. */
  record?: boolean;
}
interface Fixture {
  about: string;
  steps: Step[];
  /** The steps the snapshot is taken after; the last step when missing. */
  checkpoints?: string[];
  /** Check a depth-1 clone of the repo instead of the repo. */
  shallow?: boolean;
}
type Counts = Record<string, number>;
interface Snapshot {
  format: number;
  check: { exit: number; problems: Counts };
  migrate:
    | { exit: number; applied: string[]; todo: Counts; otherProblems: number }
    | { exit: number; refused: true };
  afterMigrate?: { format: number; problems: Counts; acceptedAtV1: boolean };
}

type Json = Record<string, unknown>;
const isRec = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStep = (v: unknown): v is Step =>
  isRec(v) && typeof v['dir'] === 'string' && typeof v['date'] === 'string';
const isFixture = (v: unknown): v is Fixture =>
  isRec(v) &&
  typeof v['about'] === 'string' &&
  Array.isArray(v['steps']) &&
  v['steps'].every(isStep);
/** Drops what a command writes to stderr. */
const drop = (): void => undefined;
const isProblem = (v: unknown): v is { id: string } => isRec(v) && typeof v['id'] === 'string';
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

function readFixture(name: string): Fixture {
  const f = readJson(join(DIR, name, 'fixture.json'));
  if (!isFixture(f)) throw new Error(`${name}/fixture.json has the wrong shape`);
  return f;
}

function git(cwd: string, args: string[], date?: string): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
  if (date) env['GIT_AUTHOR_DATE'] = env['GIT_COMMITTER_DATE'] = `${date}T12:00:00Z`;
  return execFileSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function commit(root: string, message: string, date: string): void {
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '--allow-empty', '-m', message], date);
}

/** Builds the fixture's repo up to and including step `upto`, in a new temp folder. */
function buildRepo(name: string, fixture: Fixture, upto: string): string {
  const root = mkdtempSync(join(tmpdir(), `archeion-fixture-${name}-`));
  git(root, ['init', '-q', '-b', 'main']);
  configure(root);
  for (const step of fixture.steps) {
    const from = join(DIR, name, 'steps', step.dir);
    cpSync(from, root, {
      recursive: true,
      filter: (src) => !src.endsWith(`/${DELETE}`) && !src.endsWith(`/${PATHS}`),
    });
    for (const p of lines(join(from, DELETE)))
      rmSync(join(root, p), { recursive: true, force: true });
    for (const p of lines(join(from, PATHS))) {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), '');
    }
    commit(root, step.dir, step.date);
    if (step.record) {
      const sha = git(root, ['rev-parse', 'HEAD']).trim();
      const state = { commit: sha, date: `${step.date}T12:00:00Z` };
      writeFileSync(join(root, HOME, 'state.json'), `${JSON.stringify(state, null, 2)}\n`);
      commit(root, `record state at ${step.dir}`, step.date);
    }
    if (step.dir === upto) break;
  }
  if (!fixture.shallow) return root;
  const clone = mkdtempSync(join(tmpdir(), `archeion-fixture-${name}-shallow-`));
  rmSync(clone, { recursive: true });
  git(tmpdir(), ['clone', '-q', '--depth', '1', `file://${root}`, clone]);
  configure(clone);
  return clone;
}

/** The repo's own git config, so no user or system setting changes a commit. */
const SETTINGS: [string, string][] = [
  ['user.email', 'fixture@example.com'],
  ['user.name', 'Fixture'],
  ['core.autocrlf', 'false'],
  ['commit.gpgsign', 'false'],
];
function configure(root: string): void {
  for (const [k, v] of SETTINGS) git(root, ['config', k, v]);
}

/** A copy of a built repo, so each phase starts from the same commit. */
function copyRepo(root: string): string {
  const to = mkdtempSync(join(tmpdir(), 'archeion-fixture-phase-'));
  cpSync(root, to, { recursive: true });
  return to;
}

const formatOf = (root: string): number => {
  try {
    const c = readJson(join(root, CONFIG));
    const v = isRec(c) ? c['formatVersion'] : undefined;
    return typeof v === 'number' ? v : 0;
  } catch {
    return 0;
  }
};

function counts(ids: string[]): Counts {
  const out: Counts = {};
  for (const id of ids.toSorted()) out[id] = (out[id] ?? 0) + 1;
  return out;
}

const formatClass = (id: string): boolean => isCheckId(id) && CHECK_IDS[id].class === 'format';

describe('format fixtures', () => {
  const cwd = process.cwd();
  let out: string[] = [];
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  const keep = (...a: unknown[]) => void out.push(a.join(' '));
  /** Captures stdout as `out`, and drops what goes to stderr. */
  function capture(): void {
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.spyOn(console, 'log').mockImplementation(keep);
    vi.spyOn(console, 'error').mockImplementation(drop);
    vi.spyOn(console, 'warn').mockImplementation(drop);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      out.push(String(s));
      return true;
    });
  }
  async function cli(root: string, args: string[]): Promise<{ exit: number; json: unknown }> {
    process.chdir(root);
    out = [];
    const exit = await run(args);
    let json: unknown;
    try {
      json = JSON.parse(out.join(''));
    } catch {
      json = undefined;
    }
    return { exit, json };
  }
  /** `check --json` with the README rebuilt first, so a renderer change trips nothing. */
  async function checkIds(root: string): Promise<{ exit: number; ids: string[] }> {
    await cli(root, ['build']);
    const { exit, json } = await cli(root, ['check', '--json']);
    const problems = isRec(json) && Array.isArray(json['problems']) ? json['problems'] : [];
    return { exit, ids: problems.filter(isProblem).map((p) => p.id) };
  }

  async function snapshot(name: string, fixture: Fixture, upto: string): Promise<Snapshot> {
    const base = buildRepo(name, fixture, upto);
    const format = formatOf(base);
    const checked = await checkIds(copyRepo(base));

    const dry = await cli(copyRepo(base), ['migrate', '--dry-run', '--json']);
    const j = dry.json;
    const migrate: Snapshot['migrate'] =
      dry.exit === 0 && isRec(j) && Array.isArray(j['applied']) && Array.isArray(j['todo'])
        ? {
            exit: 0,
            applied: j['applied'].map((a) => (isRec(a) ? String(a['step']) : '?')),
            todo: counts(j['todo'].filter(isProblem).map((p) => p.id)),
            otherProblems: typeof j['otherProblems'] === 'number' ? j['otherProblems'] : -1,
          }
        : { exit: dry.exit, refused: true };
    const snap: Snapshot = {
      format,
      check: { exit: checked.exit, problems: counts(checked.ids) },
      migrate,
    };
    if ('refused' in migrate) return snap;

    // A real run on a clean tree, then a second run: nothing left to apply or write.
    const real = copyRepo(base);
    expect((await cli(real, ['migrate'])).exit, `${name}: migrate`).toBe(0);
    commit(real, 'archeion migrate', fixture.steps.at(-1)!.date);
    const again = await cli(real, ['migrate', '--json']);
    expect(again.exit, `${name}: migrate again`).toBe(0);
    expect(isRec(again.json) ? again.json['applied'] : undefined, `${name}: idempotent`).toEqual(
      [],
    );
    expect(git(real, ['status', '--porcelain']), `${name}: second run writes nothing`).toBe('');

    // What /archeion update would write for the to-do, committed, since pairing and
    // append-only read HEAD; then check at the new format.
    const recipe = join(DIR, name, 'recipe');
    if (existsSync(recipe)) {
      cpSync(recipe, real, { recursive: true });
      commit(real, '/archeion update', fixture.steps.at(-1)!.date);
    }
    const after = await checkIds(real);
    snap.afterMigrate = {
      format: formatOf(real),
      problems: counts(after.ids),
      acceptedAtV1: !after.ids.some(formatClass),
    };
    return snap;
  }

  const names = readdirSync(DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(DIR, d.name, 'fixture.json')))
    .map((d) => d.name);

  it('has fixtures', () => {
    expect(names.length).toBeGreaterThan(0);
  });

  for (const name of names)
    it(name, { timeout: 120_000 }, async () => {
      capture();
      const fixture = readFixture(name);
      const points = fixture.checkpoints ?? [fixture.steps.at(-1)!.dir];
      const expectedPath = join(DIR, name, 'expected.json');
      const expected: unknown = existsSync(expectedPath) ? readJson(expectedPath) : {};
      const actual: Record<string, Snapshot> = {};
      for (const point of points) {
        // oxlint-disable-next-line no-await-in-loop -- one at a time: each runs in its own cwd
        const snap = await snapshot(name, fixture, point);
        actual[point] = snap;
        // Q135: a registry format 1 accepted that now fails a format check is a bump.
        const was = isRec(expected) ? expected[point] : undefined;
        const wasAccepted =
          isRec(was) && isRec(was['afterMigrate']) && was['afterMigrate']['acceptedAtV1'] === true;
        const now = Object.keys(snap.afterMigrate?.problems ?? {}).filter(formatClass);
        if (wasAccepted && now.length > 0)
          throw new Error(
            `${name} at ${point}: format bump: raise formatVersion and add a migrate step (format 1 accepted this registry; now it fails ${now.join(', ')})`,
          );
      }
      await expect(`${JSON.stringify(actual, null, 2)}\n`).toMatchFileSnapshot(expectedPath);
    });
});
