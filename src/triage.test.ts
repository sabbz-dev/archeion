import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { frontMatterRest, NO_NAMES } from './adr.ts';
import {
  formatTriage,
  formatTriageChanged,
  triage,
  triageChanged,
  type TriageInput,
} from './triage.ts';

const ADR = [
  '# ADR 0007: Restarts',
  '',
  '- **Status:** Accepted',
  '',
  '## Decision',
  '',
  '### 1. Restart',
  '',
  'Restart a worker up to `3` times.',
  '',
  'Rules: `sup.restart-limit`, `sup.backoff`',
  '',
  '### 2. Give up',
  '',
  'Then stop.',
  '',
  '## Alternatives considered',
  '',
  '- **Replicas:** the same failure domain.',
  '- **No limit:** a crash loop.',
  '',
  '<div>raw HTML</div>',
  '',
].join('\n');

const rule = (id: string, ref: string) => ({
  id,
  events: [{ type: 'decided', date: '2026-11-03', ref, why: 'x' }],
});

function input(over: Partial<TriageInput> = {}): TriageInput {
  return {
    adrDir: 'docs/adr',
    names: NO_NAMES,
    rulesLinesFrom: '9999',
    rules: [rule('sup.restart-limit', 'adr/0007#1-restart'), rule('sup.stop', 'adr/7#2-give-up')],
    files: [{ path: 'docs/adr/0007-restarts.md', base: ADR, head: ADR }],
    base: { commit: 'abc1234', name: 'abc1234' },
    notes: [],
    ...over,
  };
}

describe('archeion triage', () => {
  it('lists each unit with its Rules: line, the rules citing it, and their mismatches', () => {
    const [a] = triage(input()).adrs;
    expect(a).toMatchObject({ file: 'docs/adr/0007-restarts.md', number: '0007', counted: true });
    expect(a!.units.map((u) => [u.name, u.rules, u.citedBy, u.mismatches])).toEqual([
      ['decision 1', ['sup.restart-limit', 'sup.backoff'], ['sup.restart-limit'], []],
      [
        'decision 2',
        [],
        ['sup.stop'],
        ['decision 2: "sup.stop" has an event citing #2-give-up, but isn\'t on its Rules: line'],
      ],
    ]);
  });

  it('links a unit to the rules citing its file by name when two ADRs share a number (amended 2026-12-04)', () => {
    const other = '# Other\n\n## Decision\n\n### 1. Restart\n\nRules: `oth.x`\n';
    const t = triage(
      input({
        rules: [
          rule('sup.restart-limit', 'adr/0007-restarts#1-restart'),
          rule('oth.x', 'adr/0007-other#1-restart'),
        ],
        files: [
          { path: 'docs/adr/0007-restarts.md', base: ADR, head: ADR },
          { path: 'docs/adr/0007-other.md', base: other, head: other },
          { path: 'docs/adr/0000-template.md', base: other, head: other },
        ],
      }),
    );
    expect(t.adrs.map((a) => [a.file, a.units[0]!.citedBy])).toEqual([
      ['docs/adr/0007-other.md', ['oth.x']],
      ['docs/adr/0007-restarts.md', ['sup.restart-limit']],
    ]);
  });

  it('lists the alternatives and the blocks the reader could not place', () => {
    const [a] = triage(input()).adrs;
    expect(a!.alternatives.map((x) => x.text)).toEqual([
      '**Replicas:** the same failure domain.',
      '**No limit:** a crash loop.',
    ]);
    expect(a!.unparsed).toEqual([expect.objectContaining({ from: 22, to: 22 })]);
  });

  it('gives each change since the base its kind, and nothing for an unchanged ADR', () => {
    expect(triage(input()).adrs[0]!.change).toBeNull();
    const head = ADR.replace('`3`', '`5`').replace('Then stop.', 'Then stop, loudly.');
    const [a] = triage(
      input({ files: [{ path: 'docs/adr/0007-restarts.md', base: ADR, head }] }),
    ).adrs;
    expect(a!.change).toBe('changed');
    expect(a!.changes!.units.map((u) => [u.name, u.kind])).toEqual([
      ['decision 1', 'changed'],
      ['decision 2', 'reworded'],
    ]);
    const added = triage(
      input({ files: [{ path: 'docs/adr/0007-restarts.md', base: undefined, head: ADR }] }),
    );
    expect(added.adrs[0]!.change).toBe('added');
    const removed = triage(
      input({ files: [{ path: 'docs/adr/0007-restarts.md', base: ADR, head: undefined }] }),
    );
    expect(removed.adrs[0]!.change).toBe('removed');
    expect(removed.withoutUnits).toEqual([]);
  });

  it('names the ADRs with no units, skips files that are not ADRs, and carries its version', () => {
    const t = triage(
      input({
        files: [
          {
            path: 'docs/adr/0008-prose.md',
            base: '# ADR\n\nJust prose.\n',
            head: '# ADR\n\nJust prose.\n',
          },
          { path: 'docs/adr/README.md', base: '# Index\n', head: '# Index\n' },
        ],
      }),
    );
    expect(t.version).toBe(2);
    expect(t.adrs.map((a) => a.file)).toEqual(['docs/adr/0008-prose.md']);
    expect(t.withoutUnits).toEqual(['docs/adr/0008-prose.md']);
    expect(t.adrs[0]!.counted).toBe(false);
    expect(formatTriage(t)).toContain('ADRs with no units (1): docs/adr/0008-prose.md');
  });

  it('prints changed ADRs in full for a person', () => {
    const head = ADR.replace('`3`', '`5`');
    const text = formatTriage(
      triage(input({ files: [{ path: 'docs/adr/0007-restarts.md', base: ADR, head }] })),
    );
    expect(text).toContain('archeion triage: 1 ADR(s), 1 changed since abc1234');
    expect(text).toContain('docs/adr/0007-restarts.md (changed): 2 unit(s)');
    expect(text).toContain(
      '  decision 1 (line 7): sup.restart-limit, sup.backoff; cited by sup.restart-limit',
    );
    expect(text).toContain('  change: decision 1 changed');
    expect(text).toContain('  alternative (line 19): **Replicas:** the same failure domain.');
  });
});

// --- ADR 0012: cheaper updates ----------------------------------------------------------

const AMENDED = [
  ADR,
  '### Amended 2026-11-20: a cap',
  '',
  'Proposed 2026-11-20, waiting for review. The cap is `10`.',
  '',
  'Rules: `sup.cap`',
  '',
].join('\n');
const ACCEPTED = AMENDED.replace(
  'Proposed 2026-11-20, waiting for review.',
  'Accepted 2026-11-21 (#12).',
);
/** The ADR with a spacing change in decision 2: a cosmetic unit change. */
const spacedStop = (t: string): string => t.replace('Then stop.', 'Then  stop');
const one = (base: string | undefined, head: string | undefined): Partial<TriageInput> => ({
  files: [{ path: 'docs/adr/0007-restarts.md', base, head }],
});

describe('archeion triage, version 2 (ADR 0012)', () => {
  it('gives each changed unit its own text at the base and now (cmd.triage-unit-text)', () => {
    const head = ADR.replace('`3`', '`5`').replace('### 2. Give up', '### 3. Give up for good');
    const [a] = triage(input(one(ADR, head))).adrs;
    expect(
      a!.changes!.units.map((c) => [c.name, c.kind, c.textAtBase !== null, c.textNow !== null]),
    ).toEqual([
      ['decision 1', 'changed', true, true],
      ['decision 2', 'removed', true, false],
      ['decision 3', 'added', false, true],
    ]);
    const [changed] = a!.changes!.units;
    expect(changed!.textAtBase).toContain('Restart a worker up to `3` times.');
    expect(changed!.textNow).toContain('Restart a worker up to `5` times.');
    expect(changed!.textNow).toContain('Rules: `sup.restart-limit`, `sup.backoff`');
    expect(changed!.textNow).not.toContain('Then stop.');
  });

  it('lists the rules its changed units name or are cited by, once each, without why or prev (cmd.triage-citing-rules)', () => {
    const rules = [
      {
        id: 'sup.restart-limit',
        statement: 'A worker restarts up to 3 times.',
        status: 'active',
        aliases: ['sup.restarts'],
        events: [
          { type: 'decided', date: '2026-11-03', ref: 'adr/0007#1-restart', why: 'x' },
          { type: 'amended', date: '2026-11-04', ref: 'adr/0007#1-restart', why: 'y', prev: 'z' },
        ],
      },
      rule('sup.stop', 'adr/7#2-give-up'),
      rule('sup.unrelated', 'adr/0001#1-other'),
    ];
    const head = ADR.replace('`3`', '`5`')
      .replace('Then stop.', 'Then stop, loudly.')
      .replace('`sup.restart-limit`, `sup.backoff`', '`sup.restarts`, `sup.backoff`');
    const t = triage(input({ rules, ...one(ADR, head) }));
    expect(t.rules).toEqual([
      {
        id: 'sup.restart-limit',
        statement: 'A worker restarts up to 3 times.',
        status: 'active',
        events: [
          { type: 'decided', date: '2026-11-03', ref: 'adr/0007#1-restart' },
          { type: 'amended', date: '2026-11-04', ref: 'adr/0007#1-restart' },
        ],
      },
      {
        id: 'sup.stop',
        statement: null,
        status: null,
        events: [{ type: 'decided', date: '2026-11-03', ref: 'adr/7#2-give-up' }],
      },
    ]);
    expect(triage(input()).rules).toEqual([]);
  });

  it('keeps only the changed ADRs, their changed units, changes and unparsed blocks with --changed (cmd.triage-changed)', () => {
    const other = '# ADR 0008: Other\n\n## Decision\n\n### 1. Other\n\nText.\n';
    const head = ADR.replace('`3`', '`5`');
    const t = triageChanged(
      input({
        files: [
          { path: 'docs/adr/0007-restarts.md', base: ADR, head },
          { path: 'docs/adr/0008-other.md', base: other, head: other },
        ],
      }),
    );
    expect(Object.keys(t)).toEqual(['version', 'base', 'notes', 'earlyStop', 'rules', 'adrs']);
    expect(t.version).toBe(2);
    expect(t.adrs).toHaveLength(1);
    const [a] = t.adrs;
    expect(Object.keys(a!)).toEqual([
      'file',
      'number',
      'counted',
      'status',
      'change',
      'units',
      'changes',
      'unparsed',
    ]);
    expect(a!.units.map((u) => u.name)).toEqual(['decision 1']);
    expect(a!.changes.units.map((c) => [c.name, c.kind])).toEqual([['decision 1', 'changed']]);
    expect(a!.unparsed).toEqual([expect.objectContaining({ from: 22, to: 22 })]);
    // A removed unit is listed as it was at the base.
    const removed = triageChanged(
      input(one(ADR, ADR.replace(/### 2\. Give up[\s\S]*?## Alt/, '## Alt'))),
    );
    expect(removed.adrs[0]!.units.map((u) => [u.name, u.line])).toEqual([['decision 2', 13]]);
    // Its mismatches were the base's: a removed unit carries none, though its ADR is counted.
    expect(removed.adrs[0]!.counted).toBe(true);
    expect(removed.adrs[0]!.units[0]).not.toHaveProperty('mismatches');
    const text = formatTriageChanged(t);
    expect(text).toContain('archeion triage --changed: 1 ADR(s) changed since abc1234');
    expect(text).toContain('docs/adr/0007-restarts.md (changed): 1 changed unit(s)');
    expect(text).toContain('  change: decision 1 changed');
    expect(text).toContain('  unparsed (lines 22-22)');
    expect(text).not.toContain('0008-other');
    expect(text).not.toContain('alternative');
  });

  it("lists a changed unit's own mismatches, and only when its ADR is counted (cmd.triage-changed-mismatches)", () => {
    const head = ADR.replace('Then stop.', 'Then stop, loudly.');
    const [a] = triageChanged(input(one(ADR, head))).adrs;
    expect(a!.units.map((u) => [u.name, u.mismatches])).toEqual([
      [
        'decision 2',
        ['decision 2: "sup.stop" has an event citing #2-give-up, but isn\'t on its Rules: line'],
      ],
    ]);
    const plain = ADR.replace('Rules: `sup.restart-limit`, `sup.backoff`\n', '');
    const [b] = triageChanged(
      input(one(plain, plain.replace('Then stop.', 'Then stop, loudly.'))),
    ).adrs;
    expect(b!.counted).toBe(false);
    expect(b!.units).toHaveLength(1);
    expect(b!.units[0]).not.toHaveProperty('mismatches');
    // The unchanged unit's mismatches are check's to report.
    const unchanged = triageChanged(input(one(ADR, ADR.replace('`3`', '`5`')))).adrs[0]!;
    expect(unchanged.units.map((u) => [u.name, u.mismatches])).toEqual([['decision 1', []]]);
  });

  it('prints only the notes with --changed when there is no base (cmd.triage-changed-no-base)', () => {
    const t = triageChanged(
      input({
        base: null,
        notes: ['format 0: run archeion migrate', 'no changes listed: no commit yet'],
      }),
    );
    expect(t).toMatchObject({ base: null, earlyStop: false, rules: [], adrs: [] });
    expect(formatTriageChanged(t)).toBe(
      'note    format 0: run archeion migrate\nnote    no changes listed: no commit yet\n',
    );
  });

  it('carries the early-stop verdict as one field (cmd.triage-early-stop-verdict)', () => {
    const verdict = (base: string | undefined, head: string | undefined, over = {}) =>
      triage(input({ ...one(base, head), ...over })).earlyStop;
    // No ADR changed, or every change cosmetic.
    expect(verdict(ADR, ADR)).toBe(true);
    expect(verdict(ADR, ADR.replace('Then stop.', 'Then  stop'))).toBe(true);
    const outside = ADR.replace('a crash loop.', 'a crash  loop');
    expect(triage(input(one(ADR, outside))).adrs[0]!.changes!.outside).toEqual([
      { what: 'section Alternatives considered', kind: 'cosmetic' },
    ]);
    expect(verdict(ADR, outside)).toBe(true);
    // No base: nothing is known to have changed.
    expect(verdict(ADR, ADR, { base: null })).toBe(false);
    // A change that isn't cosmetic, in a unit or outside the units.
    expect(verdict(ADR, ADR.replace('Then stop.', 'Then halt.'))).toBe(false);
    expect(verdict(ADR, ADR.replace('a crash loop', 'an endless crash loop'))).toBe(false);
    // Any status change, though ADR 0009 reads Proposed to Accepted as cosmetic.
    const proposed = ADR.replace('Accepted', 'Proposed');
    expect(triage(input(one(proposed, ADR))).adrs[0]!.changes!.outside).toEqual([
      { what: 'status', kind: 'cosmetic' },
    ]);
    expect(verdict(proposed, ADR)).toBe(false);
    // An acceptance line, an ADR added or removed.
    expect(verdict(AMENDED, ACCEPTED)).toBe(false);
    expect(verdict(undefined, '# ADR 0007: Restarts\n')).toBe(false);
    expect(verdict(ADR, undefined)).toBe(false);
    expect(triageChanged(input(one(ADR, ADR))).earlyStop).toBe(true);
  });

  it('blocks the stop when the front matter changed beside its status and date lines (Q198)', () => {
    const line = 'nothing for an agent to do: run archeion check --record';
    const fm = (keys: string) => `---\n${keys}---\n\n${ADR}`;
    const based = fm('title: Restarts\nstatus: accepted\ndate: 2026-01-01\n');
    const verdict = (base: string, head: string) => {
      const t = triage(input(one(base, head)));
      const c = triageChanged(input(one(base, head)));
      expect(c.earlyStop).toBe(t.earlyStop);
      expect(formatTriage(t, { nothingToDo: true }).includes(line)).toBe(t.earlyStop);
      return t;
    };
    // Another key edited beside a listed cosmetic change: blocks.
    const keyed = verdict(
      based,
      spacedStop(based.replace('title: Restarts\n', 'title: Restarts\noutdated: true\n')),
    );
    expect(keyed.adrs[0]!.changes).toEqual({
      units: [expect.objectContaining({ name: 'decision 2', kind: 'cosmetic' })],
      outside: [],
    });
    expect(keyed.earlyStop).toBe(false);
    // The same cosmetic change with the front matter as it was: stops.
    expect(verdict(based, spacedStop(based)).earlyStop).toBe(true);
    // A date-only change is listed as cosmetic, and still stops.
    const dated = verdict(based, based.replace('date: 2026-01-01', 'date: 2026-01-02'));
    expect(dated.adrs[0]!.changes!.outside).toEqual([{ what: 'date', kind: 'cosmetic' }]);
    expect(dated.earlyStop).toBe(true);
    // A status-only change: the front matter compares equal, and the status rule decides.
    const accepted = based.replace('status: accepted', 'status: proposed');
    expect(frontMatterRest(accepted)).toBe(frontMatterRest(based));
    const status = verdict(accepted, based);
    expect(status.adrs[0]!.changes!.outside).toEqual([{ what: 'status', kind: 'cosmetic' }]);
    expect(status.earlyStop).toBe(false);
    // Front matter added or removed, beside a listed cosmetic change: blocks.
    const titled = fm('title: Restarts\n');
    expect(verdict(ADR, spacedStop(titled)).earlyStop).toBe(false);
    expect(verdict(titled, spacedStop(ADR)).earlyStop).toBe(false);
    expect(frontMatterRest(ADR)).toBeNull();
  });

  it('blocks the stop for an ADR that changed with no change listed (Q196)', () => {
    const line = 'nothing for an agent to do: run archeion check --record';
    const fronted = `---\ntitle: Restarts\n---\n\n${ADR}`;
    for (const [base, head] of [
      // A front-matter key other than the status.
      [fronted, fronted.replace('title: Restarts\n', 'title: Restarts\noutdated: true\n')],
      // A blank line at the edge of a part outside the units.
      [ADR, `${ADR}\n`],
    ] as const) {
      const t = triage(input(one(base, head)));
      expect(t.adrs[0]).toMatchObject({ change: 'changed', changes: { units: [], outside: [] } });
      expect(t.earlyStop).toBe(false);
      expect(formatTriage(t, { nothingToDo: true })).not.toContain(line);
      const c = triageChanged(input(one(base, head)));
      expect(c.earlyStop).toBe(false);
      expect(formatTriageChanged(c, { nothingToDo: true })).not.toContain(line);
    }
  });

  it('lets an acceptance line outside the units block the stop (cmd.triage-early-stop-verdict)', () => {
    const base = `${ADR}\n## Consequences\n\nProposed 2026-01-01, waiting for review.\n`;
    const head = base.replace(
      'Proposed 2026-01-01, waiting for review.',
      'Accepted 2026-01-02 (#5).',
    );
    const t = triage(input(one(base, head)));
    expect(t.adrs[0]!.changes!.units).toEqual([]);
    expect(t.adrs[0]!.changes!.outside).toEqual([
      { what: 'section Consequences', kind: 'cosmetic', acceptance: true },
    ]);
    expect(t.earlyStop).toBe(false);
    expect(formatTriage(t, { nothingToDo: true })).not.toContain(
      'nothing for an agent to do: run archeion check --record',
    );
  });

  it('lists the rules of units on the base side, removed or in a removed ADR (cmd.triage-citing-rules)', () => {
    const ruled = ADR.replace('Then stop.\n', 'Then stop.\n\nRules: `sup.stop`\n');
    const gone = ruled.replace(/### 2\. Give up[\s\S]*?## Alt/, '## Alt');
    const unit = triage(input(one(ruled, gone)));
    expect(unit.adrs[0]!.changes!.units.map((c) => [c.name, c.kind])).toEqual([
      ['decision 2', 'removed'],
    ]);
    expect(unit.rules.map((r) => r.id)).toEqual(['sup.stop']);
    expect(triageChanged(input(one(ruled, undefined))).rules.map((r) => r.id)).toEqual([
      'sup.restart-limit',
      'sup.stop',
    ]);
  });

  it('marks only cosmetic changes, not one that also changes a value (cmd.triage-acceptance-mark)', () => {
    const [c] = triage(input(one(AMENDED, ACCEPTED.replace('`10`', '`12`')))).adrs[0]!.changes!
      .units;
    expect(c!.kind).toBe('changed');
    expect(c).not.toHaveProperty('acceptance');
  });

  it('marks a cosmetic unit change that touches an acceptance line (cmd.triage-acceptance-mark)', () => {
    const [a] = triage(input(one(AMENDED, ACCEPTED))).adrs;
    expect(a!.changes!.units).toEqual([
      expect.objectContaining({
        name: 'amendment "Amended 2026-11-20: a cap"',
        kind: 'cosmetic',
        acceptance: true,
      }),
    ]);
    const spaced = AMENDED.replace('The cap is', 'The cap  is');
    expect(triage(input(one(AMENDED, spaced))).adrs[0]!.changes!.units[0]).not.toHaveProperty(
      'acceptance',
    );
    expect(formatTriage(triage(input(one(AMENDED, ACCEPTED))))).toContain(
      '  change: amendment "Amended 2026-11-20: a cap" cosmetic (acceptance line)',
    );
  });

  it('says there is nothing for an agent to do only when asked, and the test holds (cmd.triage-nothing-to-do)', () => {
    const line = 'nothing for an agent to do: run archeion check --record';
    expect(formatTriage(triage(input()), { nothingToDo: true })).toContain(
      `\n${line} (no ADR changed since abc1234)\n`,
    );
    const cosmetic = triageChanged(input(one(ADR, ADR.replace('Then stop.', 'Then  stop'))));
    expect(formatTriageChanged(cosmetic, { nothingToDo: true })).toContain(
      `\n${line} (every ADR change since abc1234 is cosmetic)\n`,
    );
    expect(formatTriage(triage(input()))).not.toContain(line);
    const changed = triage(input(one(ADR, ADR.replace('`3`', '`5`'))));
    expect(formatTriage(changed, { nothingToDo: true })).not.toContain(line);
  });
});

// --- The command line, on a real git repo -------------------------------------------

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

describe('archeion triage on a repo', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
  });

  it('reads uncommitted ADR edits against the recorded base, as JSON', async () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-triage-'));
    cpSync(join(import.meta.dirname, '../fixtures/demo'), root, { recursive: true });
    for (const a of [
      ['init', '-q', '-b', 'main'],
      ['config', 'user.email', 'test@example.com'],
      ['config', 'user.name', 'Test'],
    ])
      git(root, ...a);
    process.chdir(root);
    let out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      out += String(s);
      return true;
    });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await run(['build'])).toBe(0);
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'start');
    expect(await run(['check', '--record'])).toBe(0);
    const adr = join(root, 'docs/adr/0002-public-api.md');
    writeFileSync(adr, readFileSync(adr, 'utf8').replace('`/v1/`', '`/v2/`'));
    out = '';
    expect(await run(['triage', '--json'])).toBe(0);
    const t: unknown = JSON.parse(out);
    expect(t).toMatchObject({ version: 2 });
    const adrs: unknown = typeof t === 'object' && t !== null ? Reflect.get(t, 'adrs') : undefined;
    const edited: unknown = Array.isArray(adrs)
      ? (adrs as unknown[]).find(
          (a) =>
            typeof a === 'object' &&
            a !== null &&
            Reflect.get(a, 'file') === 'docs/adr/0002-public-api.md',
        )
      : undefined;
    expect(edited).toMatchObject({
      change: 'changed',
      changes: {
        units: [{ name: 'decision 1', kind: 'changed', rulesAfter: ['api.versioned-paths'] }],
      },
    });
  });
});

const LINE = 'nothing for an agent to do: run archeion check --record';

/** The demo registry in a git repo, recorded; returns a runner that captures stdout. */
async function recorded(): Promise<{
  root: string;
  out: (args: string[], code?: number) => Promise<string>;
  commit: (file: string, from: string, to: string) => void;
}> {
  const root = mkdtempSync(join(tmpdir(), 'archeion-triage-'));
  cpSync(join(import.meta.dirname, '../fixtures/demo'), root, { recursive: true });
  for (const a of [
    ['init', '-q', '-b', 'main'],
    ['config', 'user.email', 'test@example.com'],
    ['config', 'user.name', 'Test'],
  ])
    git(root, ...a);
  process.chdir(root);
  let text = '';
  vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
    text += String(s);
    return true;
  });
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(await run(['build'])).toBe(0);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'start');
  expect(await run(['check', '--record'])).toBe(0);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'record');
  return {
    root,
    out: async (args, code = 0) => {
      text = '';
      expect(await run(args)).toBe(code);
      return text;
    },
    commit: (file, from, to) => {
      const abs = join(root, file);
      writeFileSync(abs, readFileSync(abs, 'utf8').replace(from, to));
      git(root, 'commit', '-q', '-am', 'edit');
    },
  };
}

/** A matcher for a string holding `part`. */
const holding = (part: string): unknown => expect.stringContaining(part);

describe('archeion triage on a repo, version 2 (ADR 0012)', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
  });

  it('says there is nothing for an agent to do when the test holds and check passes (cmd.triage-nothing-to-do)', async () => {
    const { out, commit } = await recorded();
    expect(await out(['triage'])).toMatch(
      new RegExp(`\n${LINE} \\(no ADR changed since \\w+\\)\n`),
    );
    expect(await out(['triage', '--changed'])).toContain(`\n${LINE} (no ADR changed since`);
    commit('docs/adr/0002-public-api.md', 'Every endpoint lives', 'Every endpoint  lives');
    expect(await out(['triage', '--changed'])).toContain(`\n${LINE} (every ADR change since`);
    // The JSON carries the verdict, not the line.
    const json = await out(['triage', '--json', '--changed']);
    expect(JSON.parse(json)).toMatchObject({ version: 2, earlyStop: true });
    expect(json).not.toContain(LINE);
    // A Rules: line is cosmetic, but one naming no rule fails check: no line.
    commit(
      'docs/adr/0002-public-api.md',
      'Rules: `api.error-codes`',
      'Rules: `api.error-codes`, `api.nope`',
    );
    expect(JSON.parse(await out(['triage', '--json']))).toHaveProperty('earlyStop', true);
    expect(await out(['triage'])).not.toContain(LINE);
  });

  it('prints no nothing-to-do line when pairing fails, though the rest of check passes (cmd.triage-nothing-to-do)', async () => {
    const { root, out } = await recorded();
    const file = join(root, '.archeion/rules/storage.json');
    const rules: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const kept = Array.isArray(rules)
      ? (rules as unknown[]).filter(
          (r) => typeof r !== 'object' || r === null || Reflect.get(r, 'id') !== 'store.compaction',
        )
      : [];
    expect(kept.length).toBeGreaterThan(0);
    writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`);
    expect(await run(['build'])).toBe(0);
    git(root, 'commit', '-q', '-am', 'drop a rule');
    // Only pairing fails: the rule's id is gone with no ADR change.
    const checked: unknown = JSON.parse(await out(['check', '--json'], 1));
    expect(checked).toMatchObject({ problems: [{ id: 'pairing.ids-removed' }] });
    expect(checked).toHaveProperty('problems.length', 1);
    const t = await out(['triage', '--json']);
    expect(JSON.parse(t)).toHaveProperty('earlyStop', true);
    expect(await out(['triage'])).not.toContain(LINE);
  });

  it('reads only the changed ADRs with --changed --json (cmd.triage-changed)', async () => {
    const { out, commit } = await recorded();
    commit('docs/adr/0002-public-api.md', '`/v1/`', '`/v2/`');
    const t: unknown = JSON.parse(await out(['triage', '--json', '--changed']));
    expect(t).toMatchObject({
      version: 2,
      earlyStop: false,
      adrs: [
        {
          file: 'docs/adr/0002-public-api.md',
          change: 'changed',
          units: [{ name: 'decision 1', rules: ['api.versioned-paths'] }],
          changes: {
            units: [
              {
                name: 'decision 1',
                kind: 'changed',
                textAtBase: holding('`/v1/`'),
                textNow: holding('`/v2/`'),
              },
            ],
            outside: [],
          },
        },
      ],
      rules: [{ id: 'api.versioned-paths' }],
    });
    expect(await out(['triage'])).not.toContain(LINE);
  });
});
