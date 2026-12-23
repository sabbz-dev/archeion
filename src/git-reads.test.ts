// What Archeion reads from git, on file names git would quote and on ADRs
// committed with CRLF line endings.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { changedBetween, deletedUnder, filesAt, gitIn, renamedIn } from './git.ts';
import { commitsSince, renamesSince } from './work.ts';

const FIXTURE = join(import.meta.dirname, '../fixtures/demo');
const DIR = 'docs/adr';
const CAFE = `${DIR}/0005-café-règles.md`;
const MOVED = `${DIR}/0005-règles-café.md`;
const ADR_2 = `${DIR}/0002-public-api.md`;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** A git repo in `root` that quotes non-ASCII paths and keeps line endings as written. */
function init(root: string): void {
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'core.autocrlf', 'false');
  // git's default; set here so a global `quotepath=false` can't hide the bug.
  git(root, 'config', 'core.quotepath', 'true');
}

function commit(root: string, msg: string): string {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', msg);
  return git(root, 'rev-parse', 'HEAD').trim();
}

const ADR_5 = ['# ADR 0005: Café rules', '', '- **Status:** Accepted', '', '## Decision', ''];

/** A field of a parsed JSON object, or `undefined`. */
const field = (o: unknown, k: string): unknown =>
  typeof o === 'object' && o !== null ? Reflect.get(o, k) : undefined;

/** The entry of `triage --json`'s `adrs` for `file`. */
const adrIn = (t: unknown, file: string): unknown => {
  const adrs = field(t, 'adrs');
  return Array.isArray(adrs)
    ? (adrs as unknown[]).find((a) => field(a, 'file') === file)
    : undefined;
};

describe('a non-ASCII ADR file name', () => {
  it('keeps its commits, its rename and its deletion', () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-git-reads-'));
    init(root);
    mkdirSync(join(root, DIR), { recursive: true });
    writeFileSync(join(root, CAFE), [...ADR_5, 'Serve `1` coffee.', ''].join('\n'));
    const added = commit(root, 'add (#1)');
    writeFileSync(join(root, CAFE), [...ADR_5, 'Serve `2` coffees.', ''].join('\n'));
    const edited = commit(root, 'edit (#2)');
    git(root, 'mv', CAFE, MOVED);
    const g = gitIn(root);
    expect(renamesSince(g, edited, DIR)).toEqual(new Map([[CAFE, MOVED]]));
    const moved = commit(root, 'rename (#3)');
    git(root, 'rm', '-q', MOVED);
    const deleted = commit(root, 'delete (#4)');

    const { commits, byFile } = commitsSince(g, added);
    expect(commits.size).toBe(3);
    expect(byFile.get(CAFE)).toEqual([moved, edited].map((c) => c.slice(0, 12)));
    expect(byFile.get(MOVED)).toEqual([deleted, moved].map((c) => c.slice(0, 12)));
    expect(changedBetween(g, added, edited)).toEqual([CAFE]);
    expect(renamedIn(g, moved, DIR)).toEqual(new Map([[CAFE, MOVED]]));
    expect(filesAt(g, moved, DIR)).toEqual([MOVED]);
    expect(deletedUnder(g, DIR)).toEqual([
      { path: MOVED, commit: deleted },
      { path: CAFE, commit: moved },
    ]);
  });
});

/** The demo registry in a git repo, built and committed, with stdout captured. */
async function demo(prepare: (root: string) => void = () => undefined): Promise<{
  root: string;
  out: (args: string[]) => Promise<string>;
}> {
  const root = mkdtempSync(join(tmpdir(), 'archeion-git-reads-'));
  cpSync(FIXTURE, root, { recursive: true });
  init(root);
  prepare(root);
  process.chdir(root);
  let text = '';
  vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
    text += String(s);
    return true;
  });
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(await run(['build'])).toBe(0);
  commit(root, 'start');
  return {
    root,
    out: async (args) => {
      text = '';
      expect(await run(args)).toBe(0);
      return text;
    },
  };
}

describe('archeion triage on git reads', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
  });

  it('lists a deleted non-ASCII ADR as removed, with its commit', async () => {
    const { root, out } = await demo();
    writeFileSync(join(root, CAFE), [...ADR_5, 'Serve `1` coffee.', ''].join('\n'));
    const base = commit(root, 'add');
    git(root, 'rm', '-q', CAFE);
    const gone = commit(root, 'delete (#7)');
    const t: unknown = JSON.parse(await out(['triage', '--json', '--changed', '--base', base]));
    expect(adrIn(t, CAFE)).toMatchObject({ units: [] });
    expect(field(field(t, 'work'), '0')).toMatchObject({
      item: 'adr',
      adr: CAFE,
      change: 'removed',
    });
    expect(field(field(t, 'commits'), gone.slice(0, 12))).toMatchObject({
      pr: '#7',
      files: [CAFE],
    });
  });

  it('reads an ADR committed with CRLF as unchanged when it is (fmt.line-endings)', async () => {
    const { root, out } = await demo((r) => {
      for (const name of readdirSync(join(r, DIR))) {
        const abs = join(r, DIR, name);
        writeFileSync(abs, readFileSync(abs, 'utf8').replaceAll('\n', '\r\n'));
      }
    });
    expect(git(root, 'cat-file', '-p', `HEAD:${ADR_2}`)).toContain('\r\n');
    await out(['check', '--record']);
    commit(root, 'record');

    const same: unknown = JSON.parse(await out(['triage', '--json']));
    expect(adrIn(same, ADR_2)).toMatchObject({ change: null });
    const none: unknown = JSON.parse(await out(['triage', '--json', '--changed']));
    expect(none).toMatchObject({ earlyStop: true, adrs: [], work: [] });

    // A real edit, still in CRLF, is listed as that unit alone.
    const abs = join(root, ADR_2);
    writeFileSync(abs, readFileSync(abs, 'utf8').replace('`/v1/`', '`/v2/`'));
    const edited: unknown = JSON.parse(await out(['triage', '--json', '--changed']));
    expect(edited).toMatchObject({
      adrs: [{ file: ADR_2, units: [{ name: 'decision 1' }] }],
      work: [
        { item: 'adr', adr: ADR_2, change: 'changed' },
        { item: 'unit', unit: 'decision 1', kind: 'changed' },
      ],
    });
    expect(field(edited, 'earlyStop')).toBe(false);
  });
});
