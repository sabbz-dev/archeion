// Refs to deleted ADRs, resolved through git history (ADR 0003, amended
// 2026-12-06), on real git repos built from the demo fixture.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { openWorkspace } from './config.ts';
import { adrFileIn } from './registry.ts';

const FIXTURE = join(import.meta.dirname, '../fixtures/demo');
const API = '.archeion/rules/api.json';
const ADR_2 = 'docs/adr/0002-public-api.md';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function init(root: string): void {
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'core.autocrlf', 'false');
}

function commit(root: string, msg: string): string {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', msg);
  return git(root, 'rev-parse', 'HEAD').trim();
}

/** A copy of the demo repo as a git repo with one commit, built. */
async function repo(): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'archeion-history-'));
  cpSync(FIXTURE, root, { recursive: true });
  init(root);
  process.chdir(root);
  expect(await run(['build'])).toBe(0);
  commit(root, 'start');
  return root;
}

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
/** The objects in a JSON list. */
const raws = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isRaw) : []);
const eventsOf = (r: Raw): Raw[] => raws(r['events']);

/** Changes the rules in `.archeion/rules/api.json`. */
function editApi(root: string, change: (rules: Raw[]) => void): void {
  const path = join(root, API);
  const rules = raws(JSON.parse(readFileSync(path, 'utf8')));
  change(rules);
  writeFileSync(path, `${JSON.stringify(rules, null, 2)}\n`);
}

/** Withdraws both API rules with an event citing `ref`. */
const withdrawApi = (root: string, ref = '#5') =>
  editApi(root, (rules) => {
    for (const r of rules) {
      r['status'] = 'withdrawn';
      const events: unknown = r['events'];
      if (Array.isArray(events))
        events.push({
          type: 'withdrawn',
          date: '2026-03-01',
          ref,
          why: 'The HTTP API was dropped.',
        });
    }
  });

describe('refs to deleted ADRs', () => {
  const cwd = process.cwd();
  let out: string[] = [];
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  function capture(): void {
    out = [];
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  }
  const text = () => out.join('\n');

  it('fails a ref to a deleted ADR on a rule that stays in force', async () => {
    capture();
    const root = await repo();
    rmSync(join(root, ADR_2));
    const del = commit(root, 'delete ADR 2');
    expect(await run(['check'])).toBe(1);
    expect(text()).toContain(
      `ref "adr/0002#1-versioned-paths": 0002-public-api.md was deleted in ${del.slice(0, 7)}. A ref to a deleted ADR holds only up to a withdrawn, superseded or removed event on the rule`,
    );
    // superseded takes an ADR or source ref, never the PR (REF_KINDS).
    expect(text()).toContain(
      'add one: withdrawn or removed may cite the PR that deleted it, superseded cites the ADR that replaced it; if the ADR was renamed or renumbered, repoint the ref instead',
    );
  });

  it('keeps the ref as written once the rule is withdrawn, citing the PR', async () => {
    capture();
    const root = await repo();
    const before = git(root, 'rev-parse', 'HEAD').trim();
    rmSync(join(root, ADR_2));
    withdrawApi(root);
    expect(await run(['build'])).toBe(0);
    commit(root, 'delete ADR 2 and withdraw its rules');
    expect(await run(['check'])).toBe(0);
    // The README labels the ref with no link; the page links the last commit that had it.
    const readme = readFileSync(join(root, '.archeion/rules/README.md'), 'utf8');
    expect(readme).toContain('· decided · ADR 0002 (deleted) · 1. Versioned paths ·');
    const data: unknown = JSON.parse(readFileSync(join(root, '.archeion/web/rules.json'), 'utf8'));
    const refs: unknown = isRaw(data) ? data['refs'] : undefined;
    expect(isRaw(refs) ? refs['adr/0002#1-versioned-paths'] : undefined).toEqual({
      label: 'ADR 0002 (deleted) · 1. Versioned paths',
      url: `https://github.com/example/demo/blob/${before}/docs/adr/0002-public-api.md#1-versioned-paths`,
    });
  });

  it('lets the closing event cite the deleted ADR itself', async () => {
    capture();
    const root = await repo();
    rmSync(join(root, ADR_2));
    withdrawApi(root, 'adr/0002#1-versioned-paths');
    expect(await run(['build'])).toBe(0);
    commit(root, 'delete ADR 2 and withdraw its rules');
    expect(await run(['check'])).toBe(0);
  });

  it('fails on a heading the deleted ADR never had', async () => {
    capture();
    const root = await repo();
    const before = git(root, 'rev-parse', 'HEAD').trim();
    rmSync(join(root, ADR_2));
    withdrawApi(root);
    editApi(root, (rules) => (eventsOf(rules[0]!)[0]!['ref'] = 'adr/0002#nothing'));
    commit(root, 'delete ADR 2');
    expect(await run(['check'])).toBe(1);
    expect(text()).toContain(
      `ref "adr/0002#nothing": no heading #nothing in 0002-public-api.md as of ${before.slice(0, 7)}, the last commit that had it`,
    );
  });

  it('asks for a repoint when the ADR was renumbered, and finds deletions in the same commit', async () => {
    capture();
    const root = await repo();
    git(root, 'mv', ADR_2, 'docs/adr/0005-public-api.md');
    rmSync(join(root, 'docs/adr/0001-store-events.md'));
    const moved = commit(root, 'renumber ADR 2, delete ADR 1');
    expect(await run(['check'])).toBe(1);
    expect(text()).toContain(
      `ref "adr/0002#1-versioned-paths": 0002-public-api.md was renamed to 0005-public-api.md in ${moved.slice(0, 7)}: repoint the ref, as adr/0005-public-api#1-versioned-paths`,
    );
    expect(text()).toContain(
      `ref "adr/0001#1-an-append-only-log": 0001-store-events.md was deleted in ${moved.slice(0, 7)}`,
    );
  });

  it('reads a number a live ADR now has as that ADR, and a ref naming the old file through history', async () => {
    capture();
    const root = await repo();
    rmSync(join(root, ADR_2));
    writeFileSync(join(root, 'docs/adr/0002-other.md'), '# ADR 0002: Other\n\n## Decision\n');
    withdrawApi(root);
    commit(root, 'replace ADR 2');
    expect(await run(['check'])).toBe(1);
    expect(text()).toContain(
      'ref "adr/0002#1-versioned-paths": no heading #1-versioned-paths in 0002-other.md',
    );
    capture();
    editApi(root, (rules) => {
      for (const r of rules)
        for (const e of eventsOf(r))
          e['ref'] = String(e['ref']).replace('adr/0002#', 'adr/0002-public-api#');
    });
    expect(await run(['build'])).toBe(0);
    commit(root, 'name the old file');
    expect(await run(['check'])).toBe(0);
  });

  it('says the history is missing in a shallow clone', async () => {
    capture();
    const root = await repo();
    rmSync(join(root, ADR_2));
    withdrawApi(root);
    expect(await run(['build'])).toBe(0);
    commit(root, 'delete ADR 2 and withdraw its rules');
    const shallow = mkdtempSync(join(tmpdir(), 'archeion-shallow-'));
    execFileSync('git', ['clone', '-q', '--depth', '1', `file://${root}`, shallow], {
      stdio: 'ignore',
    });
    process.chdir(shallow);
    expect(await run(['check'])).toBe(1);
    expect(text()).toContain(
      'ref "adr/0002#1-versioned-paths": no ADR 0002 in docs/adr, and this clone\'s history is shallow, so a deleted ADR can\'t be looked up: fetch the full history',
    );
  });

  it('fails as before outside a git repo', async () => {
    capture();
    const root = mkdtempSync(join(tmpdir(), 'archeion-nogit-'));
    cpSync(FIXTURE, root, { recursive: true });
    rmSync(join(root, ADR_2));
    process.chdir(root);
    expect(await run(['check'])).toBe(1);
    expect(text()).toContain('ref "adr/0002#1-versioned-paths": no ADR 0002 in docs/adr');
    expect(text()).not.toContain('shallow');
  });
});

const removed = (date: string, ref: string): Raw => ({
  type: 'removed',
  date,
  ref,
  why: 'The HTTP API was taken out.',
});

/** Drops the repeat from each API rule, adding `extra` events after it. */
const dropRepeat = (root: string, extra: Raw[]) =>
  editApi(root, (rules) => {
    for (const r of rules) {
      const events: unknown = r['events'];
      if (!Array.isArray(events)) continue;
      events.pop();
      events.push(...extra);
    }
  });

/** ADR 2 deleted and both API rules closed by `removed` twice in a row, merged. */
async function merged(): Promise<{ root: string; base: string }> {
  const root = await repo();
  rmSync(join(root, ADR_2));
  editApi(root, (rules) => {
    for (const r of rules) {
      r['status'] = 'withdrawn';
      const events: unknown = r['events'];
      if (Array.isArray(events))
        events.push(removed('2026-03-01', '#5'), removed('2026-03-02', '#6'));
    }
  });
  expect(await run(['build'])).toBe(0);
  return { root, base: commit(root, 'delete ADR 2 and remove its rules twice') };
}

// ADR 0003, amended 2026-12-07: a repeat close that's already merged is put right
// with a corrected event citing the PR, since the deleted ADR leaves no other ref.
describe('a repeated close on a rule whose ADR is deleted', () => {
  const cwd = process.cwd();
  let out: string[] = [];
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  function capture(): void {
    out = [];
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  }
  const text = () => out.join('\n');
  it('fails the repeat and points to a corrected event as well as a reopened one', async () => {
    capture();
    await merged();
    expect(await run(['check'])).toBe(1);
    expect(text()).toContain(
      'the removed 2026-03-02 event closes a rule the removed 2026-03-01 event already closed: drop it, with a corrected event whose "corrects" is "removed 2026-03-02" when it was already merged, or add a reopened event between them',
    );
  });

  it('passes check --base once the repeat is dropped and a corrected event citing the PR replaces it', async () => {
    capture();
    const { root, base } = await merged();
    git(root, 'switch', '-q', '-c', 'fix');
    dropRepeat(root, [
      {
        type: 'corrected',
        date: '2026-03-10',
        ref: '#7',
        why: 'The second removed event repeated the first.',
        corrects: 'removed 2026-03-02',
      },
    ]);
    expect(await run(['build'])).toBe(0);
    commit(root, 'drop the repeated removed event');
    expect(await run(['check', '--base', base])).toBe(0);
  });

  it('still fails a dropped repeat with no corrected event, since events are append-only', async () => {
    capture();
    const { root, base } = await merged();
    git(root, 'switch', '-q', '-c', 'fix');
    dropRepeat(root, []);
    expect(await run(['build'])).toBe(0);
    commit(root, 'drop the repeated removed event');
    expect(await run(['check', '--base', base])).toBe(1);
    expect(text()).toContain('events are append-only, but "removed 2026-03-02"');
  });
});

// Question 235: an ADR moved to a file that isn't an ADR, such as `archive/`, reads as
// deleted (ADR 0003, amended 2026-12-16): no rename, so `ref.adr-deleted` applies and a
// closing event clears it, and `triage` suggests closing.
describe('an ADR moved to a file that is not an ADR', () => {
  const cwd = process.cwd();
  const ARCHIVED = 'docs/adr/archive/0002-public-api.md';
  let out: string[] = [];
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  /** The demo as a git repo, built and recorded, with output captured. */
  async function recorded(): Promise<{ root: string; base: string }> {
    const root = await repo();
    out = [];
    vi.stubEnv('GITHUB_ACTIONS', '');
    const keep = (...a: unknown[]) => void out.push(a.join(' '));
    vi.spyOn(console, 'log').mockImplementation(keep);
    vi.spyOn(console, 'error').mockImplementation(keep);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      out.push(String(s));
      return true;
    });
    expect(await run(['check', '--record'])).toBe(0);
    return { root, base: commit(root, 'record') };
  }
  const archive = (root: string) => {
    mkdirSync(join(root, 'docs/adr/archive'));
    git(root, 'mv', ADR_2, ARCHIVED);
  };
  const ids = (): string[] =>
    [...out.join('\n').matchAll(/\[([a-z.-]+)\]$/gm)].map((m) => m[1] ?? '');
  async function check(...args: string[]): Promise<number> {
    out = [];
    return run(['check', ...args]);
  }

  it('fails ref.adr-deleted, not ref.adr-renamed, while the move is staged', async () => {
    const { root } = await recorded();
    archive(root);
    expect(await check()).toBe(1);
    expect(ids()).toEqual(['ref.adr-deleted', 'ref.adr-deleted']);
    expect(out.join('\n')).toContain(
      'ref "adr/0002#1-versioned-paths": 0002-public-api.md was deleted in the working tree.',
    );
    // A closing event clears it.
    withdrawApi(root);
    expect(await run(['build'])).toBe(0);
    expect(await check()).toBe(0);
  });

  it('fails ref.adr-deleted once committed, and passes once the rules are closed', async () => {
    const { root, base } = await recorded();
    archive(root);
    const moved = commit(root, 'archive ADR 2');
    expect(await check()).toBe(1);
    expect(out.join('\n')).toContain(
      `ref "adr/0002#2-errors-carry-a-code": 0002-public-api.md was deleted in ${moved.slice(0, 7)}.`,
    );
    expect(ids().filter((id) => id.startsWith('ref.'))).toEqual([
      'ref.adr-deleted',
      'ref.adr-deleted',
    ]);
    withdrawApi(root);
    expect(await run(['build'])).toBe(0);
    commit(root, 'close the API rules');
    expect(await check()).toBe(0);
    expect(await check('--base', base)).toBe(0);
  });

  it('lists the ADR as removed in triage, with its suggestion to close and no repoint items', async () => {
    const { root, base } = await recorded();
    archive(root);
    commit(root, 'archive ADR 2');
    out = [];
    expect(await run(['triage', '--json', '--changed', '--base', base])).toBe(0);
    const parsed: unknown = JSON.parse(out.join(''));
    const work = raws(isRaw(parsed) ? parsed['work'] : undefined);
    const adr = work.find((w) => w['item'] === 'adr');
    expect(adr).toMatchObject({
      adr: ADR_2,
      change: 'removed',
      suggested: 'withdrawn or superseded',
    });
    expect(adr).not.toHaveProperty('renamedTo');
    expect(
      work.filter((w) => w['item'] === 'unit').map((w) => [w['kind'], w['suggested']]),
    ).toEqual([
      ['removed', 'withdrawn or superseded'],
      ['removed', 'withdrawn or superseded'],
    ]);
    expect(work.filter((w) => w['item'] === 'repoint')).toEqual([]);
    expect(work.some((w) => w['adr'] === ARCHIVED)).toBe(false);
  });

  /** `triage --json --changed --base <base>`'s work items. */
  async function workSince(base: string): Promise<Raw[]> {
    out = [];
    expect(await run(['triage', '--json', '--changed', '--base', base])).toBe(0);
    const parsed: unknown = JSON.parse(out.join(''));
    return raws(isRaw(parsed) ? parsed['work'] : undefined);
  }

  it('reads an ADR renumbered and later archived as deleted, through its renames', async () => {
    const { root, base } = await recorded();
    git(root, 'mv', ADR_2, 'docs/adr/0003-public-api.md');
    commit(root, 'renumber ADR 2');
    mkdirSync(join(root, 'docs/adr/archive'));
    git(root, 'mv', 'docs/adr/0003-public-api.md', 'docs/adr/archive/0003-public-api.md');
    const moved = commit(root, 'archive it');
    expect(await check()).toBe(1);
    expect(ids().filter((id) => id.startsWith('ref.'))).toEqual([
      'ref.adr-deleted',
      'ref.adr-deleted',
    ]);
    expect(out.join('\n')).toContain(
      `ref "adr/0002#1-versioned-paths": 0002-public-api.md was later 0003-public-api.md and was deleted in ${moved.slice(0, 7)}.`,
    );
    // Triage agrees: base to HEAD, the ADR was removed.
    const work = await workSince(base);
    expect(work.find((w) => w['item'] === 'adr')).toMatchObject({
      adr: ADR_2,
      change: 'removed',
      suggested: 'withdrawn or superseded',
    });
    expect(work.filter((w) => w['item'] === 'repoint')).toEqual([]);
    // A closing event clears it, as for any deleted ADR.
    withdrawApi(root);
    expect(await run(['build'])).toBe(0);
    commit(root, 'close the API rules');
    expect(await check()).toBe(0);
  });

  it('follows two renumbers before the archive, and the page links the first file', async () => {
    const { root, base } = await recorded();
    git(root, 'mv', ADR_2, 'docs/adr/0003-public-api.md');
    commit(root, 'renumber ADR 2 to 3');
    git(root, 'mv', 'docs/adr/0003-public-api.md', 'docs/adr/0004-public-api.md');
    const second = commit(root, 'renumber it to 4');
    // While the last file is there, the ref is repointed to it, naming that rename.
    expect(await check()).toBe(1);
    expect(out.join('\n')).toContain(
      `ref "adr/0002#1-versioned-paths": 0002-public-api.md was later 0003-public-api.md and was renamed to 0004-public-api.md in ${second.slice(0, 7)}: repoint the ref, as adr/0004-public-api#1-versioned-paths`,
    );
    mkdirSync(join(root, 'docs/adr/archive'));
    git(root, 'mv', 'docs/adr/0004-public-api.md', 'docs/adr/archive/0004-public-api.md');
    const moved = commit(root, 'archive it');
    expect(await check()).toBe(1);
    expect(ids().filter((id) => id.startsWith('ref.'))).toEqual([
      'ref.adr-deleted',
      'ref.adr-deleted',
    ]);
    expect(out.join('\n')).toContain(
      `ref "adr/0002#2-errors-carry-a-code": 0002-public-api.md was later 0004-public-api.md and was deleted in ${moved.slice(0, 7)}.`,
    );
    withdrawApi(root);
    expect(await run(['build'])).toBe(0);
    commit(root, 'close the API rules');
    expect(await check()).toBe(0);
    // The page links the ref to the file it names, at the last commit that had it.
    const data: unknown = JSON.parse(readFileSync(join(root, '.archeion/web/rules.json'), 'utf8'));
    const refs: unknown = isRaw(data) ? data['refs'] : undefined;
    expect(isRaw(refs) ? refs['adr/0002#1-versioned-paths'] : undefined).toMatchObject({
      url: `https://github.com/example/demo/blob/${base}/docs/adr/0002-public-api.md#1-versioned-paths`,
    });
  });

  it('reads a move from a file that is not an ADR as an addition, with no renamedFrom', async () => {
    const { root } = await recorded();
    mkdirSync(join(root, 'docs/adr/archive'));
    writeFileSync(
      join(root, 'docs/adr/archive/0003-extra.md'),
      '# ADR 0003: Extra\n\n- **Status:** Accepted\n- **Date:** 2026-04-01\n\n## Decision\n\n### 1. One extra\n\nThere is one extra.\n',
    );
    const base = commit(root, 'an archived file');
    git(root, 'mv', 'docs/adr/archive/0003-extra.md', 'docs/adr/0003-extra.md');
    commit(root, 'bring it back');
    const adr = (await workSince(base)).find((w) => w['item'] === 'adr');
    expect(adr).toMatchObject({ adr: 'docs/adr/0003-extra.md', change: 'added' });
    expect(adr).not.toHaveProperty('renamedFrom');
  });

  it('still reads a move to `<n>-<name>/README.md` as a rename of the same ADR', async () => {
    const { root, base } = await recorded();
    mkdirSync(join(root, 'docs/adr/0002-public-api'));
    git(root, 'mv', ADR_2, 'docs/adr/0002-public-api/README.md');
    commit(root, 'move ADR 2 into a folder');
    out = [];
    expect(await run(['triage', '--json', '--changed', '--base', base])).toBe(0);
    const parsed: unknown = JSON.parse(out.join(''));
    const work = raws(isRaw(parsed) ? parsed['work'] : undefined);
    const adr = work.find((w) => w['item'] === 'adr' && w['change'] === 'removed');
    expect(adr).toMatchObject({ adr: ADR_2, renamedTo: 'docs/adr/0002-public-api/README.md' });
    expect(adr).not.toHaveProperty('suggested');
    // The number is kept, so the refs hold.
    expect(await check()).toBe(1);
    expect(ids().filter((id) => id.startsWith('ref.'))).toEqual([]);
  });
});

describe('adrFileIn', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('takes an ADR file as readAdrs finds it: `.md`, at most one folder down', () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-adr-file-in-'));
    git(root, 'init', '-q', '-b', 'main');
    mkdirSync(join(root, '.archeion'));
    writeFileSync(
      join(root, '.archeion/archeion.json'),
      JSON.stringify({
        formatVersion: 1,
        adrDir: 'docs/adr',
        adr: { files: ['*/<n>-*.md', '*/*/<n>-*.md', '<n>-*.txt'] },
      }),
    );
    openWorkspace(root);
    expect(adrFileIn('docs/adr/0002-api.md')).toBe('0002-api.md');
    expect(adrFileIn('docs/adr/0002-api/README.md')).toBe('0002-api/README.md');
    expect(adrFileIn('docs/adr/old/0002-api.md')).toBe('old/0002-api.md');
    // A pattern matches, but readAdrs looks no deeper than one folder, and reads `.md` only.
    expect(adrFileIn('docs/adr/old/2020/0002-api.md')).toBeUndefined();
    expect(adrFileIn('docs/adr/0002-api.txt')).toBeUndefined();
    // Outside the folder, or not numbered.
    expect(adrFileIn('docs/0002-api.md')).toBeUndefined();
    expect(adrFileIn('docs/adr/README.md')).toBeUndefined();
  });
});
