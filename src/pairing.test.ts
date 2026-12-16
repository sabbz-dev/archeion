import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { eventAt, idsIn, isRuleFile, pairProblems, unchangedEvents } from './pairing.ts';
import { NO_NAMES } from './adr.ts';

// --- The decision (ADR 0007, decisions 3 to 5) ------------------------------------

const RULES = '.archeion/rules';
const sup = (ids: string[]) => JSON.stringify(ids.map((id) => ({ id })));
const WITH_LINES = [
  '# ADR 0007',
  '',
  '- **Status:** Accepted',
  '',
  '## Context',
  '',
  'Workers crash.',
  '',
  '## Decision',
  '',
  '### 1. Restart',
  '',
  'Restart a worker up to `3` times.',
  '',
  'Rules: `sup.restart-limit`',
  '',
].join('\n');
/** WITH_LINES with one change. */
const edit = (from: string, to: string) => WITH_LINES.replace(from, to);
const ruleJson = (statement: string) => JSON.stringify([{ id: 'sup.restart-limit', statement }]);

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
    adrNames: { ...NO_NAMES, files: opts.adrFiles ?? [] },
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

/** A rules file with one rule and these events. */
const rule = (events: object[], extra: object = {}) =>
  JSON.stringify([{ id: 'sup.restart-limit', ...extra, events }]);

/** A rules file whose one rule, in this status, cites ADR 7. */
const cites = (status: string) =>
  JSON.stringify([
    { id: 'sup.restart-limit', status, events: [{ type: 'decided', ref: 'adr/7#1-restart' }] },
  ]);

const ev = (type: string, date: string, ref: string, why = 'w') => ({ type, date, ref, why });

describe('pairing ADR changes with rule changes', () => {
  const rulesFile = { base: sup(['sup.restart-limit']), head: sup(['sup.restart-limit']) };

  const ADR7 = 'docs/adr/0007-bus.md';
  const RULE_FILE = `${RULES}/supervision.json`;
  const pair = (
    head: string,
    rules = rulesFile,
    extra: Partial<Parameters<typeof decide>[0]> = {},
  ) =>
    decide({
      changed: [ADR7, ...(rules.base === rules.head ? [] : [RULE_FILE])],
      files: { [ADR7]: { base: WITH_LINES, head }, [RULE_FILE]: rules },
      ...extra,
    });

  it('fails a unit that changed when no rule on its Rules: line did, even if another rules file did', () => {
    const p = pair(edit('`3`', '`5`'));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ file: ADR7 });
    expect(p[0]!.message).toContain(
      'decision 1 changed since abc1234, but no rule on its Rules: line changed (sup.restart-limit)',
    );
    const other = decide({
      changed: [ADR7, `${RULES}/durability.json`],
      files: {
        [ADR7]: { base: WITH_LINES, head: edit('`3`', '`5`') },
        [RULE_FILE]: rulesFile,
        [`${RULES}/durability.json`]: { base: sup(['dur.a']), head: sup(['dur.a', 'dur.b']) },
      },
    });
    expect(other).toHaveLength(1);
    expect(pair(edit('Restart a', 'Start a'))[0]!.message).toContain('decision 1 was reworded');
  });

  it('passes it with a change to a rule on the line, a new id on the line, or --no-rules', () => {
    const changed = { base: ruleJson('Three restarts.'), head: ruleJson('Five restarts.') };
    expect(pair(edit('`3`', '`5`'), changed)).toEqual([]);
    const formatted = { base: ruleJson('Three.'), head: `${ruleJson('Three.')}\n` };
    expect(pair(edit('`3`', '`5`'), formatted)).toHaveLength(1);
    const newId = edit('`3`', '`5`').replace(
      '`sup.restart-limit`',
      '`sup.restart-limit`, `sup.backoff`',
    );
    expect(pair(newId)).toEqual([]);
    expect(pair(edit('`3`', '`5`'), rulesFile, { noRules: true })).toEqual([]);
  });

  it('passes a cosmetic edit, or one outside the units, without --no-rules', () => {
    expect(pair(edit('Restart a worker up to', 'restart a worker  up to'))).toEqual([]);
    expect(pair(edit('Workers crash.', 'Workers crash under load.'))).toEqual([]);
    expect(pair(edit('Accepted', 'Accepted 2026-11-20 (#12)'))).toEqual([]);
  });

  it('fails an ending status unless a rule citing the ADR changed', () => {
    const superseded = edit('Accepted', 'Superseded by ADR 0009');
    const p = pair(superseded, { base: cites('active'), head: cites('active') });
    expect(p).toHaveLength(1);
    expect(p[0]!.message).toContain(
      'its status ended since abc1234, but no rule citing ADR 0007 changed',
    );
    expect(pair(superseded, { base: cites('active'), head: cites('superseded') })).toEqual([]);
  });

  it('pairs a unit with no Rules: line, in a counted ADR, against any rules change', () => {
    const md =
      '# ADR\n\n## Decision\n\n### 1. One\n\nRules: `sup.restart-limit`\n\n### 2. Two\n\nText.\n';
    const files = (rules: { base?: string; head?: string }) => ({
      [ADR7]: { base: md, head: md.replace('Text.', 'New text.') },
      [RULE_FILE]: rules,
    });
    const p = decide({ changed: [ADR7], files: files(rulesFile) });
    expect(p.map((x) => x.message)).toEqual([
      "decision 2 was reworded since abc1234, but .archeion/rules/ didn't: update the rules it adds or changes, or pass --no-rules if the edit changes no fact",
    ]);
    const any = { base: sup(['sup.restart-limit']), head: sup(['sup.restart-limit', 'sup.x']) };
    expect(decide({ changed: [ADR7, RULE_FILE], files: files(any) })).toEqual([]);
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

  it('counts a new ADR and a deleted one, unit by unit', () => {
    const withLine = { head: WITH_LINES };
    expect(
      decide({ changed: ['docs/adr/0030-new.md'], files: { 'docs/adr/0030-new.md': withLine } }),
    ).toEqual([]);
    const noLine = { head: WITH_LINES.replace('Rules: `sup.restart-limit`', '') };
    expect(
      decide({ changed: ['docs/adr/0030-new.md'], files: { 'docs/adr/0030-new.md': noLine } }),
    ).toHaveLength(1);
    const deleted = decide({
      changed: ['docs/adr/0003-old.md'],
      files: { 'docs/adr/0003-old.md': { base: WITH_LINES } },
    });
    expect(deleted.map((x) => x.message)).toEqual([
      expect.stringContaining(
        'decision 1 was removed since abc1234, but no rule on its Rules: line changed',
      ),
    ]);
  });

  it('pairs nothing in a repo with no Rules: lines and no rulesLinesFrom', () => {
    const p = decide({
      rulesLinesFrom: '',
      changed: ['docs/adr/20250114-new.md'],
      files: { 'docs/adr/20250114-new.md': { head: '# ADR\n' } },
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

  describe('past events are append-only (amended 2026-12-06)', () => {
    const file = `${RULES}/supervision.json`;
    const decided = { type: 'decided', date: '2026-11-27', ref: 'adr/7#1-restart', why: 'A.' };
    const built = { type: 'built', date: '2026-11-28', ref: '#4', why: 'B.' };
    /** The problems for the rule going from `base` to `head` events, with no ADR change. */
    const from = (base: object[], head: object[], extra: object = {}) =>
      decide({
        rulesLinesFrom: '',
        changed: [file],
        files: { [file]: { base: rule(base), head: rule(head, extra) } },
      }).map((p) => p.message);

    it('passes an appended event, one with an earlier date, and a new ref or why', () => {
      const withdrawn = { type: 'withdrawn', date: '2026-12-01', ref: '#9', why: 'C.' };
      expect(from([decided], [decided, built, withdrawn])).toEqual([]);
      expect(from([built], [decided, built])).toEqual([]);
      expect(from([decided], [{ ...decided, ref: 'adr/0007-x#1-restart', why: 'Again.' }])).toEqual(
        [],
      );
    });

    it('fails a past event retyped, redated or deleted, even in a repo with no Rules: lines', () => {
      const retyped = from([decided, built], [{ ...decided, type: 'proposed', ref: '#3' }, built]);
      expect(retyped).toEqual([
        expect.stringContaining(
          'sup.restart-limit: events are append-only, but "decided 2026-11-27" from abc1234 is no longer on the rule with that type and date. Put it back and add a new event for what changed; if it was recorded wrong, add a corrected event with "corrects": "decided 2026-11-27". A deleted ADR or a changed decision isn\'t a correction: add a withdrawn, superseded or amended event',
        ),
      ]);
      expect(from([decided, built], [{ ...decided, date: '2026-11-26' }, built])).toHaveLength(1);
      expect(from([decided, built], [built])).toHaveLength(1);
      expect(from([decided, decided], [decided])).toHaveLength(1);
    });

    it('follows a renamed rule through its aliases, and leaves a removed one to decision 4', () => {
      const renamed = decide({
        rulesLinesFrom: '',
        changed: [file],
        files: {
          [file]: {
            base: rule([decided, built]),
            head: JSON.stringify([
              { id: 'sup.restart-cap', aliases: ['sup.restart-limit'], events: [built] },
            ]),
          },
        },
      });
      expect(renamed.map((p) => p.message)).toEqual([
        expect.stringContaining('sup.restart-limit: events are append-only'),
      ]);
      const gone = decide({
        rulesLinesFrom: '',
        changed: [file],
        files: { [file]: { base: rule([decided]), head: '[]' } },
      });
      expect(gone.map((p) => p.message)).toEqual([
        expect.stringContaining('rule ids removed since abc1234: sup.restart-limit'),
      ]);
    });

    it('lets each "corrects" excuse one past event of its type and date', () => {
      const fix = {
        type: 'corrected',
        date: '2026-12-06',
        ref: 'adr/7#1-restart',
        why: 'It was proposed, not decided.',
        corrects: 'decided 2026-11-27',
      };
      const proposed = { ...decided, type: 'proposed' };
      expect(from([decided, built], [proposed, built, fix])).toEqual([]);
      expect(from([decided, decided, built], [proposed, built, fix])).toHaveLength(1);
      expect(from([decided, built], [proposed, built, { ...fix, type: 'clarified' }])).toHaveLength(
        1,
      );
    });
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

  // ADR 0003, amended 2026-12-16: matched as event.rewritten matches, plus the ref string.
  it('finds the events the base already had with the same ref, by rule id or alias', () => {
    const base = [
      {
        id: 'a.one',
        events: [
          ev('decided', '2026-01-01', 'adr/0001#x'),
          ev('amended', '2026-02-01', 'adr/0001#y'),
        ],
      },
      { id: 'a.old', events: [ev('decided', '2026-01-05', 'adr/0002#x')] },
      {
        id: 'a.two',
        events: [
          ev('clarified', '2026-03-01', 'adr/0003#x'),
          ev('clarified', '2026-03-01', 'adr/0003#y'),
        ],
      },
    ];
    const head = [
      {
        id: 'a.one',
        events: [
          ev('decided', '2026-01-01', 'adr/0001#x', 'a reworded why'),
          ev('amended', '2026-02-01', 'adr/0005#y'),
          ev('amended', '2026-04-01', 'adr/0001#y'),
        ],
      },
      { id: 'a.new', aliases: ['a.old'], events: [ev('decided', '2026-01-05', 'adr/0002#x')] },
      {
        id: 'a.two',
        events: [
          ev('clarified', '2026-03-01', 'adr/0003#y'),
          ev('clarified', '2026-03-01', 'adr/0003#x'),
          ev('clarified', '2026-03-01', 'adr/0003#x'),
        ],
      },
    ];
    expect([...unchangedEvents(base, head)].toSorted()).toEqual(
      [
        eventAt('a.one', 0),
        eventAt('a.new', 0),
        eventAt('a.two', 0),
        eventAt('a.two', 1),
      ].toSorted(),
    );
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
    expect(out.join('\n')).toContain('(no base: nothing compared)');
  });

  it('says which base it paired against and how many ADR files changed since', async () => {
    capture();
    await repo();
    expect(await run(['check', '--record'])).toBe(0);
    out = [];
    expect(await run(['check'])).toBe(0);
    expect(out.join('\n')).toMatch(/paired against [0-9a-f]{7}: 0 ADR file\(s\) changed since/);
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
    expect(out.join('\n')).toContain(`${ADR}: decision 2 was reworded since`);
    expect(await run(['check', '--no-rules'])).toBe(0);
  });

  it('passes an ADR change that comes with a rules change', async () => {
    capture();
    const root = await repo();
    expect(await run(['check', '--record'])).toBe(0);
    append(root, ADR, '\nA new paragraph.\n');
    const file = join(root, '.archeion/rules/api.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/\n$/, '\n\n'));
    commit(root, 'edit the ADR, and reformat its rules');
    expect(await run(['check'])).toBe(1);
    const rules: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(rules)) throw new Error('not a list');
    const errors: unknown = rules[1];
    if (typeof errors !== 'object' || errors === null) throw new Error('no rule');
    Reflect.set(errors, 'knob', '`ErrorBody.code`');
    writeFileSync(file, `${JSON.stringify(rules, null, 2)}\n`);
    expect(await run(['build'])).toBe(0);
    commit(root, 'change the rule');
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
    expect(out.join('\n')).toContain('was reworded since the merge base of main and HEAD');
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
