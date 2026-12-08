import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import type { MigrateJson } from './migrate.ts';

type Json = Record<string, unknown>;
type RuleJson = Json & { events: Json[] };

const isRec = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isRule = (v: unknown): v is RuleJson =>
  isRec(v) && Array.isArray(v['events']) && v['events'].every(isRec);
const isMigrateJson = (v: unknown): v is MigrateJson =>
  isRec(v) && v['version'] === 1 && Array.isArray(v['applied']) && Array.isArray(v['todo']);

const FIXTURE = join(import.meta.dirname, '../fixtures/demo');
const HOME = '.archeion';
const CONFIG = `${HOME}/archeion.json`;
const API = `${HOME}/rules/api.json`;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');
/** A JSON file the test wrote, as the shape it wrote. */
const readJson = (root: string, path: string): unknown => JSON.parse(read(root, path));
/** archeion.json as an object. */
function readConfig(root: string): Json {
  const v = readJson(root, CONFIG);
  if (!isRec(v)) throw new Error('archeion.json is not an object');
  return v;
}
/** The API rules file, as rules with their events. */
function readApi(root: string): RuleJson[] {
  const v = readJson(root, API);
  if (!Array.isArray(v) || !v.every(isRule)) throw new Error('api.json is not a list of rules');
  return v;
}
const write = (root: string, path: string, text: string) => writeFileSync(join(root, path), text);
const writeJson = (root: string, path: string, v: unknown) =>
  write(root, path, `${JSON.stringify(v, null, 2)}\n`);

function commit(root: string, msg: string): void {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', msg);
}

/**
 * The demo repo as a format 0 registry, the way 0.2 left one: no formatVersion, a rule
 * closed by its last event but still decided with a target, one superseded with no
 * supersededBy, and a second ADR 0002 that makes every bare `adr/0002` ref ambiguous.
 */
function v0Repo(): string {
  const root = mkdtempSync(join(tmpdir(), 'archeion-migrate-'));
  cpSync(FIXTURE, root, { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'core.autocrlf', 'false');
  const config = readConfig(root);
  delete config['formatVersion'];
  writeJson(root, CONFIG, config);
  const api = readApi(root);
  const errors = api.find((r) => r['id'] === 'api.error-codes')!;
  errors.events.push({
    type: 'superseded',
    date: '2026-02-12',
    ref: 'adr/0002#2-errors-carry-a-code',
    why: 'Replaced by problem details.',
  });
  api.push({
    id: 'api.pagination',
    statement: 'Lists are paged with a cursor.',
    status: 'decided',
    target: '2.0.0',
    events: [
      {
        type: 'decided',
        date: '2026-01-20',
        ref: 'adr/0002#2-errors-carry-a-code',
        why: 'Large lists.',
      },
      { type: 'withdrawn', date: '2026-02-10', ref: '#12', why: 'Dropped before it was built.' },
    ],
  });
  writeJson(root, API, api);
  const adr = 'docs/adr/0002-public-api.md';
  write(
    root,
    adr,
    read(root, adr).replace(
      'Rules: `api.error-codes`',
      'Rules: `api.error-codes`, `api.pagination`',
    ),
  );
  write(
    root,
    'docs/adr/0002-other.md',
    '# ADR 0002: Another decision\n\n## Decision\n\n### 1. Something else\n\nA second ADR that took the same number.\n',
  );
  commit(root, 'start');
  return root;
}

describe('archeion migrate', () => {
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
    const keep = (...a: unknown[]) => void out.push(a.join(' '));
    vi.spyOn(console, 'log').mockImplementation(keep);
    vi.spyOn(console, 'error').mockImplementation(keep);
    vi.spyOn(console, 'warn').mockImplementation(keep);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      out.push(String(s));
      return true;
    });
  }
  const migrateJson = async (...args: string[]): Promise<MigrateJson> => {
    out = [];
    expect(await run(['migrate', '--json', ...args])).toBe(0);
    const res: unknown = JSON.parse(out.join(''));
    if (!isMigrateJson(res)) throw new Error(`not migrate's JSON: ${out.join('')}`);
    return res;
  };

  it('does the steps that need no judgement, and lists the rest as check problems', async () => {
    capture();
    const root = v0Repo();
    process.chdir(root);
    const res = await migrateJson();
    expect(Object.keys(res)).toEqual([
      'version',
      'from',
      'to',
      'applied',
      'todo',
      'otherProblems',
      'notices',
    ]);
    expect(res).toMatchObject({ version: 1, from: 0, to: 1 });
    expect(res.applied.map((a) => a.step)).toEqual([
      'format-version',
      'close-rule',
      'repoint-shared',
      'repoint-shared',
      'repoint-shared',
      'repoint-shared',
      'readme',
    ]);

    // formatVersion goes first when there's no $schema.
    expect(Object.keys(readConfig(root))[0]).toBe('formatVersion');
    // The closed rule keeps its keys in order, with no target: ship would reopen it.
    const api = readApi(root);
    const paged = api.find((r) => r['id'] === 'api.pagination')!;
    expect(Object.keys(paged)).toEqual(['id', 'statement', 'status', 'events']);
    expect(paged['status']).toBe('withdrawn');
    // Every ref to the shared number names the one file with the heading.
    const refs = api.flatMap((r) => r.events.map((e) => e['ref']));
    expect(refs.filter((r) => String(r).startsWith('adr/0002#'))).toEqual([]);
    expect(refs).toContain('adr/0002-public-api#1-versioned-paths');
    // Past events keep their type and date; only refs moved.
    expect(paged.events.map((e) => `${String(e['type'])} ${String(e['date'])}`)).toEqual([
      'decided 2026-01-20',
      'withdrawn 2026-02-10',
    ]);

    // What's left needs a judgement: which rule superseded api.error-codes, and the
    // second ADR 0002's Rules: line.
    expect(res.todo.map((p) => p.id).toSorted()).toEqual([
      'rule.closed-status',
      'unit.rules-line-missing',
    ]);
    expect(res.todo.find((p) => p.id === 'rule.closed-status')?.rule).toBe('api.error-codes');
    expect(res.notices.map((n) => n.message).join('\n')).toMatch(
      /in the same commit, then run archeion skill/,
    );

    // check agrees: those two problems, and no format notice.
    out = [];
    expect(await run(['check'])).toBe(1);
    const checked = out.join('\n');
    expect(checked).toContain('[rule.closed-status]');
    expect(checked).toContain('[unit.rules-line-missing]');
    expect(checked).not.toContain('format 0');
    expect(checked).toMatch(/2 problem\(s\)/);
  });

  it('runs again with nothing to do, and rewrites nothing', async () => {
    capture();
    const root = v0Repo();
    process.chdir(root);
    expect(await run(['migrate'])).toBe(0);
    commit(root, 'migrated');
    out = [];
    expect(await run(['migrate'])).toBe(0);
    expect(out.join('')).toMatch(/^archeion migrate: format 1, nothing to migrate/);
    expect(out.join('')).toContain('to do: 2 problem(s)');
    expect(git(root, 'status', '--porcelain', '--untracked-files=no')).toBe('');
    const again = await migrateJson();
    expect(again).toMatchObject({ from: 1, to: 1, applied: [] });
    expect(again.todo).toHaveLength(2);
  });

  it('needs a clean tree, but a dry run works on a dirty one and writes nothing', async () => {
    capture();
    const root = v0Repo();
    process.chdir(root);
    write(
      root,
      'docs/adr/0001-store-events.md',
      `${read(root, 'docs/adr/0001-store-events.md')}\n`,
    );
    const before = read(root, API);
    expect(await run(['migrate'])).toBe(1);
    expect(out.join('\n')).toMatch(/needs a clean tree.*docs\/adr\/0001-store-events\.md/);
    expect(read(root, API)).toBe(before);

    const dry = await migrateJson('--dry-run');
    expect(dry.applied.map((a) => a.step)).toContain('close-rule');
    expect(dry.todo.map((p) => p.id).toSorted()).toEqual([
      'rule.closed-status',
      'unit.rules-line-missing',
    ]);
    expect(read(root, API)).toBe(before);
    expect(readConfig(root)).not.toHaveProperty('formatVersion');

    out = [];
    expect(await run(['migrate', '--dry-run'])).toBe(0);
    expect(out.join('')).toMatch(/format 0 to 1 \(dry run: nothing written\)/);
    expect(out.join('')).not.toContain('archeion migrate wrote');
  });

  it('allows untracked files', async () => {
    capture();
    const root = v0Repo();
    process.chdir(root);
    write(root, 'notes.txt', 'mine\n');
    expect(await run(['migrate'])).toBe(0);
  });

  it('puts formatVersion after $schema, and reads an explicit 0 as format 0', async () => {
    capture();
    const root = v0Repo();
    writeJson(root, CONFIG, {
      $schema: 'x.json',
      formatVersion: 0,
      ...readConfig(root),
    });
    commit(root, 'schema');
    process.chdir(root);
    expect((await migrateJson()).from).toBe(0);
    expect(Object.keys(readConfig(root)).slice(0, 2)).toEqual(['$schema', 'formatVersion']);
  });

  it('refuses a newer format, and a rules file it cannot read', async () => {
    capture();
    const root = v0Repo();
    process.chdir(root);
    writeJson(root, CONFIG, { ...readConfig(root), formatVersion: 2 });
    commit(root, 'newer');
    expect(await run(['migrate'])).toBe(1);
    expect(out.join('\n')).toMatch(/upgrade @sabbz\/archeion/);

    const other = v0Repo();
    process.chdir(other);
    write(other, API, '[ not json');
    commit(other, 'broken');
    out = [];
    expect(await run(['migrate'])).toBe(1);
    expect(out.join('\n')).toMatch(
      /can't rewrite what it can't read: \.archeion\/rules\/api\.json/,
    );
  });

  it('repoints a ref to an ADR git saw renamed, and leaves rules/schema.json with a notice', async () => {
    capture();
    const root = v0Repo();
    git(root, 'mv', 'docs/adr/0001-store-events.md', 'docs/adr/0003-store-events.md');
    write(root, `${HOME}/rules/schema.json`, '{}\n');
    commit(root, 'renumbered');
    process.chdir(root);
    const res = await migrateJson();
    expect(res.applied.filter((a) => a.step === 'repoint-renamed').length).toBeGreaterThan(0);
    const refs = read(root, `${HOME}/rules/storage.json`);
    expect(refs).not.toContain('adr/0001#');
    expect(refs).toContain('adr/0003-store-events#');
    expect(read(root, `${HOME}/rules/schema.json`)).toBe('{}\n');
    expect(res.notices.map((n) => n.message).join('\n')).toMatch(
      /rules\/schema\.json is left as it is/,
    );
  });

  it('counts pairing problems apart from the to-do', async () => {
    capture();
    const root = v0Repo();
    process.chdir(root);
    // Record a base, then change an ADR unit with no rule change: a pairing problem.
    writeJson(root, `${HOME}/state.json`, { commit: git(root, 'rev-parse', 'HEAD').trim() });
    commit(root, 'state');
    const adr = 'docs/adr/0002-public-api.md';
    write(root, adr, read(root, adr).replace('such as `not_found`', 'such as `gone`'));
    commit(root, 'edit');
    const res = await migrateJson();
    expect(res.todo.every((p) => !p.id.startsWith('pairing.'))).toBe(true);
    expect(res.otherProblems).toBeGreaterThan(0);
    expect(out.join('')).not.toContain('pairing.');
  });
});
