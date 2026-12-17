// Bare ADR numbers read at the base (ADR 0003, amended 2026-12-16), on real git
// repos built from the demo fixture. The base is the commit `repo()` makes, passed
// as `--base`, since the fixture has no state.json.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readRefsAtBase, repoints } from './at-base.ts';
import { run } from './cli.ts';
import { openWorkspace } from './config.ts';
import { gitIn } from './git.ts';
import { readAdrs, readRegistry } from './registry.ts';

const FIXTURE = join(import.meta.dirname, '../fixtures/demo');
const API = '.archeion/rules/api.json';
const ADR_1 = 'docs/adr/0001-store-events.md';
const ADR_2 = 'docs/adr/0002-public-api.md';
const OTHER = 'docs/adr/0002-other.md';
/** An ADR 2 unlike the demo's, so git reads the demo's as deleted, not renamed. */
const OTHER_TEXT =
  '# ADR 0002: Queue retries\n\n- **Status:** Accepted\n- **Date:** 2026-04-01\n\n## Decision\n\n### 1. Retry three times\n\nA failed job is retried three times, a minute apart, then parked.\n';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function commit(root: string, msg: string): string {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', msg);
  return git(root, 'rev-parse', 'HEAD').trim();
}

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const raws = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isRaw) : []);

/** Changes the rules in `.archeion/rules/api.json`. */
function editApi(root: string, change: (rules: Raw[]) => void): void {
  const path = join(root, API);
  const rules = raws(JSON.parse(readFileSync(path, 'utf8')));
  change(rules);
  writeFileSync(path, `${JSON.stringify(rules, null, 2)}\n`);
}

/** Rewrites the refs of the API rules' events with `edit`. */
const editRefs = (root: string, edit: (ref: string) => string) =>
  editApi(root, (rules) => {
    for (const r of rules) for (const e of raws(r['events'])) e['ref'] = edit(String(e['ref']));
  });

/** Withdraws both API rules with an event citing `ref`. */
const withdrawApi = (root: string, ref = '#5') =>
  editApi(root, (rules) => {
    for (const r of rules) {
      r['status'] = 'withdrawn';
      const events: unknown = r['events'];
      if (Array.isArray(events))
        events.push({ type: 'withdrawn', date: '2026-03-01', ref, why: 'The API was dropped.' });
    }
  });

describe('bare ADR numbers read at the base', () => {
  const cwd = process.cwd();
  let stdout: string[] = [];
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  function capture(): void {
    stdout = [];
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process.stdout, 'write').mockImplementation((s: string | Uint8Array) => {
      stdout.push(String(s));
      return true;
    });
  }

  /** A copy of the demo repo as a git repo with one commit, built; returns it and that commit. */
  async function repo(): Promise<{ root: string; base: string }> {
    const root = mkdtempSync(join(tmpdir(), 'archeion-at-base-'));
    cpSync(FIXTURE, root, { recursive: true });
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 'test@example.com');
    git(root, 'config', 'user.name', 'Test');
    git(root, 'config', 'core.autocrlf', 'false');
    process.chdir(root);
    capture();
    expect(await run(['build'])).toBe(0);
    return { root, base: commit(root, 'start') };
  }

  /** `check --json`'s ref problems, against `base` when given. */
  async function refProblems(base?: string): Promise<{ id: string; message: string }[]> {
    stdout = [];
    await run(['check', '--json', ...(base === undefined ? [] : ['--base', base])]);
    const out: unknown = JSON.parse(stdout.join(''));
    return raws(isRaw(out) ? out['problems'] : [])
      .map((p) => ({ id: String(p['id']), message: String(p['message']) }))
      .filter((p) => p.id.startsWith('ref.'));
  }

  it('fails a ref whose ADR was renamed and whose number another file took, naming the new file', async () => {
    const { root, base } = await repo();
    git(root, 'mv', ADR_2, 'docs/adr/0005-public-api.md');
    writeFileSync(join(root, OTHER), OTHER_TEXT);
    const moved = commit(root, 'renumber ADR 2 to 5, and a new ADR 2');
    const found = await refProblems(base);
    expect(found.map((p) => p.id)).toEqual(['ref.adr-number-reused', 'ref.adr-number-reused']);
    expect(found[0]!.message).toBe(
      `api.versioned-paths, event 1: ref "adr/0002#1-versioned-paths": at the base it meant 0002-public-api.md, which was renamed to 0005-public-api.md in ${moved.slice(0, 7)}, and ADR 0002 is now 0002-other.md: repoint the ref, as adr/0005-public-api#1-versioned-paths`,
    );
    // The way out: a ref edited since the base resolves in the working tree.
    editRefs(root, (ref) => ref.replace('adr/0002#', 'adr/0005#'));
    expect(await refProblems(base)).toEqual([]);
  });

  it('fails a ref whose ADR was deleted and whose number another file took, naming the deleted file', async () => {
    const { root, base } = await repo();
    rmSync(join(root, ADR_2));
    writeFileSync(join(root, OTHER), OTHER_TEXT);
    const del = commit(root, 'replace ADR 2');
    const found = await refProblems(base);
    expect(found.map((p) => p.id)).toEqual(['ref.adr-number-reused', 'ref.adr-number-reused']);
    expect(found[0]!.message).toBe(
      `api.versioned-paths, event 1: ref "adr/0002#1-versioned-paths": at the base it meant 0002-public-api.md, which was deleted in ${del.slice(0, 7)}, and ADR 0002 is now 0002-other.md: name the deleted file, as adr/0002-public-api#1-versioned-paths, and close the rule if its decision is gone; if the ADR moved, repoint the ref to its new file instead`,
    );
    // Closing alone is not enough: the bare number would mean the new file after the next record.
    withdrawApi(root);
    expect((await refProblems(base)).map((p) => p.id)).toContain('ref.adr-number-reused');
    // Naming the deleted file, on a closed rule, holds.
    editRefs(root, (ref) => ref.replace('adr/0002#', 'adr/0002-public-api#'));
    expect(await refProblems(base)).toEqual([]);
  });

  it('reads an ADR moved to a file that is not an ADR as deleted, when its number was taken (question 235)', async () => {
    const { root, base } = await repo();
    mkdirSync(join(root, 'docs/adr/archive'));
    git(root, 'mv', ADR_2, 'docs/adr/archive/0002-public-api.md');
    writeFileSync(join(root, OTHER), OTHER_TEXT);
    const moved = commit(root, 'archive ADR 2, and a new ADR 2');
    const found = await refProblems(base);
    expect(found.map((p) => p.id)).toEqual(['ref.adr-number-reused', 'ref.adr-number-reused']);
    expect(found[0]!.message).toBe(
      `api.versioned-paths, event 1: ref "adr/0002#1-versioned-paths": at the base it meant 0002-public-api.md, which was deleted in ${moved.slice(0, 7)}, and ADR 0002 is now 0002-other.md: name the deleted file, as adr/0002-public-api#1-versioned-paths, and close the rule if its decision is gone; if the ADR moved, repoint the ref to its new file instead`,
    );
    openWorkspace(root);
    const adrs = readAdrs(root);
    const list = repoints(readRefsAtBase(gitIn(root), base, readRegistry(root), adrs), adrs);
    expect(list.map((p) => [p.rule, p.to, p.deleted])).toEqual([
      ['api.versioned-paths', 'adr/0002-public-api#1-versioned-paths', true],
      ['api.error-codes', 'adr/0002-public-api#2-errors-carry-a-code', true],
    ]);
    // Naming the deleted file, on a closed rule, holds: no ref.adr-renamed.
    editRefs(root, (ref) => ref.replace('adr/0002#', 'adr/0002-public-api#'));
    withdrawApi(root);
    expect(await refProblems(base)).toEqual([]);
  });

  it('reads a number deleted before the base, and taken after it, as the deleted file', async () => {
    const { root } = await repo();
    rmSync(join(root, ADR_2));
    withdrawApi(root);
    expect(await run(['build'])).toBe(0);
    const del = commit(root, 'delete ADR 2 and withdraw its rules');
    expect(await refProblems(del)).toEqual([]);
    // The new ADR 2 has the old one's headings, so the working tree alone would read it silently.
    writeFileSync(
      join(root, OTHER),
      `${OTHER_TEXT}\n### 1. Versioned paths\n\nJobs carry a version.\n`,
    );
    commit(root, 'a new ADR 2');
    const found = await refProblems(del);
    expect(found.map((p) => p.id)).toContain('ref.adr-number-reused');
    expect(found.find((p) => p.message.includes('#1-versioned-paths'))!.message).toBe(
      `api.versioned-paths, event 1: ref "adr/0002#1-versioned-paths": at the base it meant 0002-public-api.md, which was deleted in ${del.slice(0, 7)}, and ADR 0002 is now 0002-other.md: name the deleted file, as adr/0002-public-api#1-versioned-paths, and close the rule if its decision is gone; if the ADR moved, repoint the ref to its new file instead, such as adr/0002-other#1-versioned-paths`,
    );
  });

  it('names the last file an ADR had when it was renamed and then deleted', async () => {
    const { root, base } = await repo();
    git(root, 'mv', ADR_2, 'docs/adr/0005-public-api.md');
    writeFileSync(join(root, OTHER), OTHER_TEXT);
    commit(root, 'renumber ADR 2 to 5, and a new ADR 2');
    rmSync(join(root, 'docs/adr/0005-public-api.md'));
    const del = commit(root, 'delete ADR 5');
    const found = await refProblems(base);
    expect(found.map((p) => p.id)).toEqual(['ref.adr-number-reused', 'ref.adr-number-reused']);
    expect(found[0]!.message).toBe(
      `api.versioned-paths, event 1: ref "adr/0002#1-versioned-paths": at the base it meant 0002-public-api.md, which was later 0005-public-api.md and was deleted in ${del.slice(0, 7)}, and ADR 0002 is now 0002-other.md: name the deleted file, as adr/0005-public-api#1-versioned-paths, and close the rule if its decision is gone; if the ADR moved, repoint the ref to its new file instead`,
    );
    // Following the message passes: the ref names the last file, on a closed rule.
    withdrawApi(root);
    editRefs(root, (ref) => ref.replace('adr/0002#', 'adr/0005-public-api#'));
    expect(await refProblems(base)).toEqual([]);
    const at = readRefsAtBase(gitIn(root), base, readRegistry(root), readAdrs(root));
    expect(at.moved.size).toBe(0);
  });

  it('fails each side of two swapped numbers with the file it meant', async () => {
    const { root, base } = await repo();
    git(root, 'mv', ADR_1, 'docs/adr/0002-store-events.md');
    git(root, 'mv', ADR_2, 'docs/adr/0001-public-api.md');
    commit(root, 'swap ADRs 1 and 2');
    const found = await refProblems(base);
    expect(found.every((p) => p.id === 'ref.adr-number-reused')).toBe(true);
    const text = found.map((p) => p.message).join('\n');
    expect(text).toContain('repoint the ref, as adr/0002-store-events#1-an-append-only-log');
    expect(text).toContain('repoint the ref, as adr/0001-public-api#1-versioned-paths');
  });

  it('leaves a number two files shared at the base to the working tree', async () => {
    const { root } = await repo();
    writeFileSync(
      join(root, 'docs/adr/0002-old.md'),
      '# ADR 0002: Cache layers\n\n## Decision\n\n### 9. Warm caches\n\nEach node warms its cache from a snapshot taken at midnight.\n',
    );
    commit(root, 'an old ADR 2');
    rmSync(join(root, 'docs/adr/0002-old.md'));
    writeFileSync(join(root, OTHER), OTHER_TEXT);
    const base = commit(root, 'replace the old ADR 2 with another');
    const found = await refProblems(base);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((p) => p.id === 'ref.ambiguous')).toBe(true);
  });

  it('gives no repoint item to a retitle, or to a deleted ADR whose number is empty', async () => {
    const { root, base } = await repo();
    git(root, 'mv', ADR_2, 'docs/adr/0002-http-api.md');
    rmSync(join(root, ADR_1));
    commit(root, 'retitle ADR 2, delete ADR 1');
    openWorkspace(root);
    const adrs = readAdrs(root);
    const at = readRefsAtBase(gitIn(root), base, readRegistry(root), adrs);
    expect([...at.moved.values()].map((m) => m.rule).toSorted()).toEqual([
      'api.error-codes',
      'api.versioned-paths',
      'store.append-only',
      'store.flush-batch',
      'store.flush-batch',
      'store.no-database',
    ]);
    expect(repoints(at, adrs)).toEqual([]);
  });

  it('keeps a shared number ambiguous', async () => {
    const { root, base } = await repo();
    writeFileSync(join(root, OTHER), OTHER_TEXT);
    commit(root, 'a second ADR 2');
    const found = await refProblems(base);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((p) => p.id === 'ref.ambiguous')).toBe(true);
  });

  it('passes an ADR retitled with its number kept, when git sees the rename', async () => {
    const { root, base } = await repo();
    git(root, 'mv', ADR_2, 'docs/adr/0002-http-api.md');
    commit(root, 'retitle ADR 2');
    expect(await refProblems(base)).toEqual([]);
  });

  it('points a retitle git reads as deleted at the file that has the number now', async () => {
    const { root, base } = await repo();
    rmSync(join(root, ADR_2));
    writeFileSync(
      join(root, 'docs/adr/0002-http-api.md'),
      '# ADR 0002: The HTTP surface, rewritten\n\n- **Status:** Accepted\n- **Date:** 2026-05-02\n\n## Context\n\nClients asked for stable errors and long-lived paths.\n\n## Decision\n\n### 1. Versioned paths\n\nPaths carry the major version; an old one answers 410 a year after the next.\n\n### 2. Errors carry a code\n\nError bodies are problem documents with a stable type.\n',
    );
    commit(root, 'rewrite ADR 2 under a new name');
    const found = await refProblems(base);
    expect(found.map((p) => p.id)).toContain('ref.adr-number-reused');
    expect(found[0]!.message).toContain(
      'if the ADR moved, repoint the ref to its new file instead, such as adr/0002-http-api#1-versioned-paths',
    );
  });

  it('changes nothing with no base', async () => {
    const { root } = await repo();
    git(root, 'mv', ADR_2, 'docs/adr/0005-public-api.md');
    writeFileSync(join(root, OTHER), OTHER_TEXT);
    commit(root, 'renumber ADR 2 to 5, and a new ADR 2');
    const found = await refProblems();
    expect(found.map((p) => p.id)).not.toContain('ref.adr-number-reused');
    expect(found[0]!.message).toContain('no heading #1-versioned-paths in 0002-other.md');
  });

  it('lists the refs to change, and triage cites the ADR each meant', async () => {
    const { root, base } = await repo();
    git(root, 'mv', ADR_2, 'docs/adr/0005-public-api.md');
    rmSync(join(root, ADR_1));
    // The new ADR 1 has the old one's first heading, so the working tree alone would cite it.
    writeFileSync(
      join(root, 'docs/adr/0001-other.md'),
      OTHER_TEXT.replace('0002', '0001').replace('Retry three times', 'An append-only log'),
    );
    commit(root, 'renumber ADR 2 to 5, replace ADR 1');
    openWorkspace(root);
    const at = readRefsAtBase(gitIn(root), base, readRegistry(root), readAdrs(root));
    const list = repoints(at, readAdrs(root));
    expect(list.find((p) => p.rule === 'api.versioned-paths')).toEqual({
      rule: 'api.versioned-paths',
      event: { index: 0, type: 'decided', date: '2026-01-20' },
      ref: 'adr/0002#1-versioned-paths',
      to: 'adr/0005-public-api#1-versioned-paths',
      deleted: false,
    });
    expect(list.find((p) => p.rule === 'store.append-only')).toEqual({
      rule: 'store.append-only',
      event: { index: 0, type: 'decided', date: '2026-01-10' },
      ref: 'adr/0001#1-an-append-only-log',
      to: 'adr/0001-store-events#1-an-append-only-log',
      deleted: true,
    });

    stdout = [];
    expect(await run(['triage', '--json', '--base', base])).toBe(0);
    const t: unknown = JSON.parse(stdout.join(''));
    const adrs = raws(isRaw(t) ? t['adrs'] : []);
    const citedBy = (file: string, unit: string) =>
      raws(adrs.find((a) => a['file'] === file)?.['units']).find((u) => u['name'] === unit)?.[
        'citedBy'
      ];
    expect(citedBy('docs/adr/0005-public-api.md', 'decision 1')).toEqual(['api.versioned-paths']);
    expect(citedBy(ADR_1, 'decision 1')).toEqual(['store.append-only']);
    expect(citedBy('docs/adr/0001-other.md', 'decision 1')).toEqual([]);
  });
});
