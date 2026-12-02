import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { idsIn, isRuleFile, pairProblems } from './pairing.ts';

// --- The decision (ADR 0007, decisions 3 to 5) ------------------------------------

const RULES = '.archeion/rules';
const sup = (ids: string[]) => JSON.stringify(ids.map((id) => ({ id })));
const WITH_LINES = `# ADR\n\nRules: \`sup.restart-limit\`\n`;

function decide(opts: {
  changed: string[];
  files: Record<string, { base?: string; head?: string }>;
  noRules?: boolean;
  rulesMoved?: boolean;
  rulesLinesFrom?: string;
  adrFiles?: string[];
}) {
  const files = opts.files;
  const ruleFiles = Object.keys(files).filter((p) => isRuleFile(p, RULES));
  return pairProblems({
    changed: opts.changed,
    adrDir: 'docs/adr',
    adrFiles: opts.adrFiles ?? [],
    rulesDir: RULES,
    rulesLinesFrom: opts.rulesLinesFrom ?? '0026',
    baseRuleFiles: ruleFiles.filter((p) => files[p]!.base !== undefined),
    headRuleFiles: ruleFiles.filter((p) => files[p]!.head !== undefined),
    read: (p) => ({ base: files[p]?.base, head: files[p]?.head }),
    noRules: opts.noRules === true,
    rulesMoved: opts.rulesMoved === true,
    baseName: 'abc1234',
  });
}

describe('pairing ADR changes with rule changes', () => {
  const rulesFile = { base: sup(['sup.restart-limit']), head: sup(['sup.restart-limit']) };

  it('fails an ADR change with Rules: lines and no rules change', () => {
    const p = decide({
      changed: ['docs/adr/0007-bus.md'],
      files: {
        'docs/adr/0007-bus.md': { base: WITH_LINES, head: `${WITH_LINES}more\n` },
        [`${RULES}/supervision.json`]: rulesFile,
      },
    });
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ file: 'docs/adr/0007-bus.md' });
    expect(p[0]!.message).toContain("changed since abc1234, but .archeion/rules/ didn't");
  });

  it('passes it with a rules change, or with --no-rules', () => {
    const files = {
      'docs/adr/0007-bus.md': { base: WITH_LINES, head: `${WITH_LINES}more\n` },
      [`${RULES}/supervision.json`]: rulesFile,
    };
    expect(
      decide({ changed: ['docs/adr/0007-bus.md', `${RULES}/supervision.json`], files }),
    ).toEqual([]);
    expect(decide({ changed: ['docs/adr/0007-bus.md'], files, noRules: true })).toEqual([]);
  });

  it('skips older ADRs with no Rules: lines, and files that are not ADRs', () => {
    const p = decide({
      changed: ['docs/adr/0001-one.md', 'docs/adr/README.md'],
      files: {
        'docs/adr/0001-one.md': { base: '# ADR\n', head: '# ADR\nmore\n' },
        [`${RULES}/supervision.json`]: rulesFile,
      },
    });
    expect(p).toEqual([]);
  });

  it('counts an ADR at or above rulesLinesFrom even without Rules: lines', () => {
    const p = decide({
      changed: ['docs/adr/0031-new.md'],
      files: { 'docs/adr/0031-new.md': { head: '## Decision\n\nText.\n' } },
    });
    expect(p).toHaveLength(1);
    expect(p[0]!.message).toContain(".archeion/rules/ didn't");
  });

  it('reads every ADR file name, comparing numbers as numbers', () => {
    const head = { head: '## Decision\n\nText.\n' };
    const names = [
      'docs/adr/31-new.md',
      'docs/adr/adr-031-new.md',
      'docs/adr/ADR-31-new.md',
      'docs/adr/0031-new/README.md',
      'docs/adr/RFC031.md',
    ];
    for (const name of names) {
      const p = decide({ changed: [name], files: { [name]: head }, adrFiles: ['RFC<n>.md'] });
      expect(p.map((x) => x.file)).toEqual([name]);
    }
    const below = decide({ changed: ['docs/adr/9-old.md'], files: { 'docs/adr/9-old.md': head } });
    expect(below).toEqual([]);
    const notAdr = decide({
      changed: ['docs/adr/RFC031.md'],
      files: { 'docs/adr/RFC031.md': head },
    });
    expect(notAdr).toEqual([]);
  });

  it('counts a new ADR with Rules: lines, and a deleted one that had them', () => {
    expect(
      decide({
        changed: ['docs/adr/0030-new.md'],
        files: { 'docs/adr/0030-new.md': { head: WITH_LINES } },
      }),
    ).toHaveLength(1);
    expect(
      decide({
        changed: ['docs/adr/0003-old.md'],
        files: { 'docs/adr/0003-old.md': { base: WITH_LINES } },
      }),
    ).toHaveLength(1);
  });

  it('pairs nothing in a repo with no Rules: lines and no rulesLinesFrom', () => {
    const p = decide({
      rulesLinesFrom: '9999',
      changed: ['docs/adr/0040-new.md'],
      files: { 'docs/adr/0040-new.md': { head: '# ADR\n' } },
    });
    expect(p).toEqual([]);
  });

  it('fails when an id disappears, even with --no-rules; a kept alias is fine', () => {
    const gone = decide({
      noRules: true,
      changed: [`${RULES}/supervision.json`],
      files: {
        [`${RULES}/supervision.json`]: { base: sup(['sup.a', 'sup.b']), head: sup(['sup.a']) },
      },
    });
    expect(gone).toHaveLength(1);
    expect(gone[0]!.message).toContain('rule ids removed since abc1234: sup.b');
    const renamed = decide({
      changed: [`${RULES}/supervision.json`],
      files: {
        [`${RULES}/supervision.json`]: {
          base: sup(['sup.a', 'sup.b']),
          head: JSON.stringify([{ id: 'sup.a' }, { id: 'sup.c', aliases: ['sup.b'] }]),
        },
      },
    });
    expect(renamed).toEqual([]);
    const moved = decide({
      changed: [`${RULES}/supervision.json`, `${RULES}/durability.json`],
      files: {
        [`${RULES}/supervision.json`]: { base: sup(['sup.a']), head: sup([]) },
        [`${RULES}/durability.json`]: {
          base: '[]',
          head: JSON.stringify([{ id: 'dur.a', aliases: ['sup.a'] }]),
        },
      },
    });
    expect(moved).toEqual([]);
  });

  it('lets ids disappear only with --rules-moved', () => {
    const files = {
      [`${RULES}/supervision.json`]: { base: sup(['sup.a', 'sup.b']), head: sup(['sup.a']) },
    };
    const changed = [`${RULES}/supervision.json`];
    expect(decide({ changed, files })).toHaveLength(1);
    expect(decide({ changed, files, rulesMoved: true })).toEqual([]);
  });

  it('reads ids and aliases, and nothing from broken JSON', () => {
    expect(idsIn(JSON.stringify([{ id: 'a.b', aliases: ['a.c'] }, 3, null]))).toEqual([
      'a.b',
      'a.c',
    ]);
    expect(idsIn('{')).toEqual([]);
    expect(idsIn(undefined)).toEqual([]);
  });

  it('treats only JSON files directly in the rules folder as rules files', () => {
    expect(isRuleFile(`${RULES}/api.json`, RULES)).toBe(true);
    expect(isRuleFile(`${RULES}/concepts.json`, RULES)).toBe(false);
    expect(isRuleFile(`${RULES}/keywords.json`, RULES)).toBe(false);
    expect(isRuleFile(`${RULES}/README.md`, RULES)).toBe(false);
    expect(isRuleFile(`${RULES}/sub/api.json`, RULES)).toBe(false);
  });
});

// --- The command line, on a real git repo -------------------------------------------

const FIXTURE = join(import.meta.dirname, '../fixtures/demo');

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** A copy of the demo repo as a git repo with one commit, built and recorded. */
async function repo(): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'archeion-pair-'));
  cpSync(FIXTURE, root, { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'core.autocrlf', 'false');
  process.chdir(root);
  expect(await run(['build'])).toBe(0);
  commit(root, 'start');
  return root;
}

function commit(root: string, msg: string): void {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', msg);
}

const ADR = 'docs/adr/0002-public-api.md';
const append = (root: string, path: string, text: string) =>
  writeFileSync(join(root, path), readFileSync(join(root, path), 'utf8') + text);
const state = (root: string): unknown =>
  JSON.parse(readFileSync(join(root, '.archeion/state.json'), 'utf8'));

describe('archeion check: pairing', () => {
  const cwd = process.cwd();
  let out: string[] = [];
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  function capture(): void {
    out = [];
    // Plain output, as on a terminal, even when the tests run in GitHub Actions.
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  }

  it('skips the pairing with a notice naming --record when there is no state commit', async () => {
    capture();
    await repo();
    expect(await run(['check'])).toBe(0);
    expect(out.join('\n')).toMatch(/pairing skipped: .*state\.json has no commit.*--record/);
  });

  it('writes nothing without --record, and HEAD with its date after a pass with it', async () => {
    capture();
    const root = await repo();
    expect(await run(['check'])).toBe(0);
    expect(() => state(root)).toThrow();
    expect(await run(['check', '--record'])).toBe(0);
    const head = git(root, 'rev-parse', 'HEAD').trim();
    const date = git(root, 'log', '-1', '--format=%cI').trim();
    expect(state(root)).toEqual({ commit: head, date });
  });

  it('fails an ADR change with no rules change, and passes it with --no-rules', async () => {
    capture();
    const root = await repo();
    expect(await run(['check', '--record'])).toBe(0);
    append(root, ADR, '\nA new paragraph.\n');
    commit(root, 'edit the ADR');
    expect(await run(['check'])).toBe(1);
    expect(out.join('\n')).toContain(`${ADR}: changed since`);
    expect(await run(['check', '--no-rules'])).toBe(0);
  });

  it('passes an ADR change that comes with a rules change', async () => {
    capture();
    const root = await repo();
    expect(await run(['check', '--record'])).toBe(0);
    append(root, ADR, '\nA new paragraph.\n');
    const file = join(root, '.archeion/rules/api.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/\n$/, '\n\n'));
    commit(root, 'edit the ADR and its rules');
    expect(await run(['check'])).toBe(0);
  });

  it('does not record when a check fails', async () => {
    capture();
    const root = await repo();
    expect(await run(['check', '--record'])).toBe(0);
    const recorded = state(root);
    append(root, ADR, '\nA new paragraph.\n');
    commit(root, 'edit the ADR');
    expect(await run(['check', '--record'])).toBe(1);
    expect(state(root)).toEqual(recorded);
  });

  it('pairs against the merge base with --base', async () => {
    capture();
    const root = await repo();
    git(root, 'switch', '-q', '-c', 'topic');
    append(root, ADR, '\nA new paragraph.\n');
    commit(root, 'edit the ADR');
    expect(await run(['check', '--base', 'main'])).toBe(1);
    expect(out.join('\n')).toContain('changed since the merge base of main and HEAD');
    expect(await run(['check', '--base', 'nope'])).toBe(1);
  });

  it('falls back to the commit date when the state commit is gone, and says so', async () => {
    capture();
    const root = await repo();
    const date = git(root, 'log', '-1', '--format=%cI').trim();
    writeFileSync(
      join(root, '.archeion/state.json'),
      JSON.stringify({ commit: '0123456789abcdef0123456789abcdef01234567', date }),
    );
    commit(root, 'record a commit that a squash removed');
    expect(await run(['check'])).toBe(0);
    expect(out.join('\n')).toMatch(
      /isn't in this repo's history .*pairing against the last commit/,
    );
  });

  it('fails when the state commit is gone and there is no date to fall back on', async () => {
    capture();
    const root = await repo();
    writeFileSync(
      join(root, '.archeion/state.json'),
      JSON.stringify({ commit: '0123456789abcdef0123456789abcdef01234567' }),
    );
    commit(root, 'record a missing commit');
    expect(await run(['check'])).toBe(1);
    expect(out.join('\n')).toContain('no date to fall back on');
  });
});
