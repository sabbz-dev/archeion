import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { frontMatterRest, NO_NAMES } from './adr.ts';
import { eventAt } from './pairing.ts';
import { packageInfo } from './skill.ts';
import {
  changedJson,
  formatTriage,
  formatTriageChanged,
  type OpeningFacts,
  triage,
  triageChanged,
  type TriageInput,
} from './triage.ts';
import {
  commitsSince,
  movedOnly,
  printOneItemALine,
  targetPlaceholder,
  type WorkFacts,
  type WorkItem,
} from './work.ts';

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
    expect(t.version).toBe(3);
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

describe('archeion triage for the update (ADR 0012)', () => {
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
    expect(Object.keys(t)).toEqual([
      'version',
      'base',
      'notes',
      'earlyStop',
      'rules',
      'candidates',
      'conventions',
      'commits',
      'adrs',
      'work',
    ]);
    expect(t.version).toBe(3);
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
      'listed',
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
        work: facts(),
      }),
    );
    expect(t).toMatchObject({
      base: null,
      conventions: facts().conventions,
      earlyStop: false,
      rules: [],
      candidates: [],
      commits: {},
      adrs: [],
      work: [],
    });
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

/** What the CLI looks up for the update's opening command. */
const OPENING: OpeningFacts = {
  cli: '1.2.3',
  folder: '.archeion',
  config: { formatVersion: 1, project: 'Demo' },
  state: { commit: 'abc1234', date: '2026-11-03' },
};

/** Work-list facts beside the ADRs: concepts, commits, renames and repoints (work.ts). */
function facts(over: Partial<WorkFacts> = {}): WorkFacts {
  return {
    commits: new Map([
      ['aaaaaaaaaaaa', { date: '2026-12-01', subject: 'restarts (#4)', pr: '#4', files: ['x'] }],
      ['bbbbbbbbbbbb', { date: '2026-12-02', subject: 'other', pr: null, files: ['y'] }],
    ]),
    byFile: new Map([['docs/adr/0007-restarts.md', ['aaaaaaaaaaaa']]]),
    renames: new Map(),
    conventions: {
      target: '0.4.0',
      concepts: [
        { id: 'ops', prefix: 'ops', name: 'Operations', description: 'How it runs.' },
        { id: 'supervision', prefix: 'sup', name: 'Supervision', description: 'Restarts.' },
      ],
    },
    conceptOf: new Map([
      ['sup.restart-limit', 'supervision'],
      ['sup.stop', 'supervision'],
      ['ops.alert', 'ops'],
    ]),
    repoints: [],
    ...over,
  };
}

/** A Git whose `tag --merged` lists these tags. */
const tags = (list: string[]) => ({ run: () => `${list.join('\n')}\n` });

const ev = (ref: string) => ({ type: 'decided', date: '2026-11-03', ref, why: 'x' });
const toMoved = (id: string, index: number, ref: string) => ({
  rule: id,
  event: { index, type: 'decided', date: '2026-11-03' },
  ref,
  to: `adr/0004-restarts#${ref.split('#')[1]!}`,
  deleted: false,
});

const item = (t: { work: WorkItem[] }, kind: string, name?: string): WorkItem | undefined =>
  t.work.find(
    (w) =>
      w.item === kind &&
      (name === undefined ||
        ('unit' in w && w.unit === name) ||
        ('what' in w && w.what === name) ||
        ('adr' in w && w.adr === name)),
  );

/** The part of a repoint that names the event. */
const eventOf = (id: string, index: number) => ({
  rule: id,
  event: { index, type: 'decided', date: '2026-11-03' },
});

/** The list for a change to the ADR in one commit that touched the files. */
const withFiles = (files: string[]) => {
  const log = ['\u0000aaaaaaaaaaaabbbb\t2026-12-01\tbig (#4)', '', ...files, ''].join('\n');
  const work = facts(commitsSince({ run: () => log }, 'base'));
  return triageChanged(input({ ...one(ADR, ADR.replace('`3`', '`5`')), work }));
};

describe('the update work list (ADR 0012, amended 2026-12-16)', () => {
  const KINDS = [
    '# ADR 0007: Restarts',
    '',
    '- **Status:** Accepted',
    '',
    '## Decision',
    '',
    '### 1. Restart',
    '',
    'Restart up to `3` times.',
    '',
    '### 2. Give up',
    '',
    'Then stop.',
    '',
    '### 3. Log',
    '',
    'Log each restart.',
    '',
    '### 4. Alert',
    '',
    'Alert on call.',
    '',
  ].join('\n');
  const KINDS_NOW = KINDS.replace('`3`', '`5`')
    .replace('Then stop.', 'Then stop, loudly.')
    .replace('Log each', 'Log  each')
    .replace('### 4. Alert\n\nAlert on call.\n', '### 5. Page\n\nPage the owner.\n');
  const kindRules = [
    rule('sup.restart-limit', 'adr/0007#1-restart'),
    rule('sup.stop', 'adr/7#2-give-up'),
    rule('ops.alert', 'adr/0007#4-alert'),
  ];

  it('gives each changed unit an item: a line diff, or the text of a unit added or removed (cmd.triage-unit-text)', () => {
    const t = triageChanged(input({ rules: kindRules, ...one(KINDS, KINDS_NOW), work: facts() }));
    expect(t.work.map((w) => [w.item, 'unit' in w ? w.unit : 'adr' in w ? w.adr : w.ref])).toEqual([
      ['adr', 'docs/adr/0007-restarts.md'],
      ['unit', 'decision 1'],
      ['unit', 'decision 2'],
      ['unit', 'decision 3'],
      ['unit', 'decision 4'],
      ['unit', 'decision 5'],
    ]);
    expect(item(t, 'unit', 'decision 1')).toMatchObject({
      kind: 'changed',
      diff: '@@ -3 +3 @@\n-Restart up to `3` times.\n+Restart up to `5` times.',
    });
    expect(item(t, 'unit', 'decision 4')).toMatchObject({
      kind: 'removed',
      text: holding('Alert on call.'),
    });
    expect(item(t, 'unit', 'decision 5')).toMatchObject({
      kind: 'added',
      text: holding('Page the owner.'),
    });
    expect(item(t, 'unit', 'decision 5')).not.toHaveProperty('diff');
  });

  it('suggests an event by the kind of change, and none for added, cosmetic, outside or front-matter changes (cmd.triage-work-suggested-event)', () => {
    const t = triageChanged(input({ rules: kindRules, ...one(KINDS, KINDS_NOW), work: facts() }));
    const suggested = t.work
      .filter((w) => w.item === 'unit')
      .map((w) => [w.kind, 'suggested' in w ? w.suggested : undefined]);
    expect(suggested).toEqual([
      ['changed', 'amended'],
      ['reworded', 'clarified or none'],
      ['cosmetic', undefined],
      ['removed', 'withdrawn or superseded'],
      ['added', undefined],
    ]);
    const gone = triageChanged(input({ rules: kindRules, ...one(KINDS, undefined) }));
    expect(item(gone, 'adr')).toMatchObject({ suggested: 'withdrawn or superseded' });
    const outside = triageChanged(
      input(one(ADR, ADR.replace('a crash loop.', 'a crash loop that never ends.'))),
    );
    expect(item(outside, 'outside')).not.toHaveProperty('suggested');
  });

  it('ranks candidate concepts on added and changed ADRs and units only (cmd.triage-work-concepts)', () => {
    const t = triageChanged(input({ rules: kindRules, ...one(KINDS, KINDS_NOW), work: facts() }));
    expect(item(t, 'adr')).toMatchObject({ concepts: ['supervision', 'ops'] });
    const concepts = t.work
      .filter((w) => w.item === 'unit')
      .map((w) => [w.kind, 'concepts' in w ? w.concepts : undefined]);
    expect(concepts).toEqual([
      ['changed', ['supervision', 'ops']],
      ['reworded', undefined],
      ['cosmetic', undefined],
      ['removed', undefined],
      ['added', ['supervision', 'ops']],
    ]);
    // Equal counts follow the registry's concept order.
    const tie = triageChanged(
      input({
        rules: [rule('sup.stop', 'adr/7#2-give-up'), rule('ops.alert', 'adr/0007#4-alert')],
        ...one(KINDS, KINDS_NOW),
        work: facts(),
      }),
    );
    expect(item(tie, 'adr')).toMatchObject({ concepts: ['ops', 'supervision'] });
  });

  it('scopes a changed ADR to its changed units, with its other citing rules as candidates (cmd.triage-work-candidates)', () => {
    const t = triageChanged(input(one(ADR, ADR.replace('`3`', '`5`'))));
    expect(t.rules.map((r) => r.id)).toEqual(['sup.restart-limit']);
    expect(t.candidates).toEqual([{ id: 'sup.stop', statement: null, status: null }]);
    expect(item(t, 'adr')).toMatchObject({
      rules: ['sup.restart-limit'],
      candidates: ['sup.stop'],
    });
    // The full triage keeps its list as it was.
    expect(triage(input(one(ADR, ADR.replace('`3`', '`5`')))).rules.map((r) => r.id)).toEqual([
      'sup.restart-limit',
    ]);
  });

  it('lists every ADR’s listed rules before the rules that only cite an ADR', () => {
    // 0007's Status changed, so the rules citing it come in full; 0008's unit lists `ops.x`.
    const other = '# ADR 0008: Ops\n\n## Decision\n\n### 1. X\n\nDo `1`.\n\nRules: `ops.x`\n';
    const t = triageChanged(
      input({
        rules: [...input().rules, rule('ops.x', 'adr/8#1-x')],
        files: [
          {
            path: 'docs/adr/0007-restarts.md',
            base: ADR,
            head: ADR.replace('**Status:** Accepted', '**Status:** Superseded'),
          },
          { path: 'docs/adr/0008-ops.md', base: other, head: other.replace('`1`', '`2`') },
        ],
      }),
    );
    expect(t.rules.map((r) => r.id)).toEqual(['ops.x', 'sup.restart-limit', 'sup.stop']);
  });

  it('puts every rule citing an ADR in full scope when it is removed or its Status changed (cmd.triage-citing-rules)', () => {
    // `sup.alt` cites a heading that is not a unit.
    const rules = [...input().rules, rule('sup.alt', 'adr/0007#alternatives-considered')];
    const status = triageChanged(
      input({ rules, ...one(ADR, ADR.replace('**Status:** Accepted', '**Status:** Superseded')) }),
    );
    expect(status.rules.map((r) => r.id)).toEqual(['sup.restart-limit', 'sup.stop', 'sup.alt']);
    expect(status.candidates).toEqual([]);
    expect(item(status, 'adr')).toMatchObject({
      rules: ['sup.restart-limit', 'sup.stop', 'sup.alt'],
      candidates: [],
    });
    const removed = triageChanged(input({ rules, ...one(ADR, undefined) }));
    expect(removed.rules.map((r) => r.id)).toEqual(['sup.restart-limit', 'sup.stop', 'sup.alt']);
    // An added ADR's status is part of it being added: only the rules its units list come.
    const added = triageChanged(input({ rules, ...one(undefined, ADR) }));
    expect(added.rules.map((r) => r.id)).toEqual(['sup.restart-limit', 'sup.stop']);
    expect(item(added, 'adr')).toMatchObject({
      rules: ['sup.restart-limit', 'sup.stop'],
      candidates: [],
    });
  });

  it("carries the rules' target, related and supersededBy in --changed only (cmd.triage-work-rule-fields)", () => {
    const rules = [
      {
        ...rule('sup.restart-limit', 'adr/0007#1-restart'),
        statement: 'Up to 3.',
        status: 'superseded',
        target: '0.5.0',
        related: ['sup.stop'],
        supersededBy: 'sup.restart-budget',
      },
      rule('sup.stop', 'adr/7#2-give-up'),
    ];
    const over = { rules, ...one(ADR, ADR.replace('`3`', '`5`')) };
    expect(triageChanged(input(over)).rules[0]).toEqual({
      id: 'sup.restart-limit',
      statement: 'Up to 3.',
      status: 'superseded',
      events: [{ type: 'decided', date: '2026-11-03', ref: 'adr/0007#1-restart' }],
      target: '0.5.0',
      related: ['sup.stop'],
      supersededBy: 'sup.restart-budget',
    });
    expect(triage(input(over)).rules[0]).not.toHaveProperty('target');
  });

  it("gives a change outside the units its diff or text, and the ADR's item each citing rule's decided ref (cmd.triage-work-outside-text, cmd.triage-work-cite)", () => {
    const head = ADR.replace('a crash loop.', 'a crash loop that never ends.').replace(
      '<div>raw HTML</div>',
      '<div>raw HTML</div>\n\n## Consequences\n\nMore load.',
    );
    const t = triageChanged(input(one(ADR, head)));
    expect(item(t, 'outside', 'section Alternatives considered')).toMatchObject({
      kind: 'reworded',
      diff: '@@ -4 +4 @@\n-- **No limit:** a crash loop.\n+- **No limit:** a crash loop that never ends.',
    });
    expect(item(t, 'outside', 'section Consequences')).toMatchObject({
      kind: 'added',
      text: '## Consequences\n\nMore load.',
    });
    expect(item(t, 'adr')).toMatchObject({
      cite: { 'sup.restart-limit': 'adr/0007#1-restart', 'sup.stop': 'adr/7#2-give-up' },
    });
    // An added or removed ADR's status and date are outside changes, but it has no refs to cite.
    expect(item(triageChanged(input(one(undefined, ADR))), 'outside', 'status')).toMatchObject({
      kind: 'cosmetic',
    });
    expect(item(triageChanged(input(one(undefined, ADR))), 'adr')).not.toHaveProperty('cite');
    expect(item(triageChanged(input(one(ADR, undefined))), 'adr')).not.toHaveProperty('cite');
    // With only unit changes, no refs to cite.
    expect(
      item(triageChanged(input(one(ADR, ADR.replace('`3`', '`5`')))), 'adr'),
    ).not.toHaveProperty('cite');
  });

  it('gives a front-matter change an item with its diff, and a ref to cite (cmd.triage-work-outside-text)', () => {
    const base = `---\ntags: [restarts]\n---\n${ADR}`;
    const t = triageChanged(input(one(base, base.replace('[restarts]', '[restarts, ops]'))));
    expect(t.adrs[0]!.changes).toEqual({ units: [], outside: [] });
    expect(item(t, 'frontMatter')).toMatchObject({
      diff: '@@ -1 +1 @@\n-tags: [restarts]\n+tags: [restarts, ops]',
    });
    expect(item(t, 'frontMatter')).not.toHaveProperty('suggested');
    expect(item(t, 'adr')).toHaveProperty('cite.sup\\.stop', 'adr/7#2-give-up');
    const added = triageChanged(input(one(ADR, `---\noutdated: yes\n---\n${ADR}`)));
    expect(item(added, 'frontMatter')).toMatchObject({ text: 'outdated: yes' });
  });

  it('names the ADRs an added ADR names by number, with their concepts, and its alternatives (cmd.triage-work-named-adrs, cmd.triage-work-alternatives)', () => {
    const next = [
      '# ADR 0009: Next',
      '',
      'Builds on ADR 7, and on [the old one](./0003-old.md).',
      '',
      '## Decision',
      '',
      '### 1. More',
      '',
      'More.',
      '',
      '## Alternatives considered',
      '',
      '- **Fewer:** less.',
      '',
    ].join('\n');
    const OLD = '# ADR 0003: Old\n\n## Decision\n\n### 1. Old\n\nOld.\n';
    const t = triageChanged(
      input({
        files: [
          { path: 'docs/adr/0003-old.md', base: OLD, head: OLD },
          { path: 'docs/adr/0007-restarts.md', base: ADR, head: ADR },
          { path: 'docs/adr/0009-next.md', base: undefined, head: next },
        ],
        work: facts(),
      }),
    );
    expect(item(t, 'adr', 'docs/adr/0009-next.md')).toMatchObject({
      change: 'added',
      names: [
        { adr: 'docs/adr/0007-restarts.md', concepts: ['supervision'] },
        { adr: 'docs/adr/0003-old.md', concepts: [] },
      ],
      alternatives: [{ line: 13, text: holding('Fewer') }],
      concepts: ['supervision'],
    });
    // A changed ADR lists only the alternatives it gained.
    const gained = triageChanged(
      input(one(ADR, ADR.replace('- **No limit:**', '- **Sidecars:** more.\n- **No limit:**'))),
    );
    expect(item(gained, 'adr')).toMatchObject({
      alternatives: [{ text: holding('Sidecars') }],
    });
    expect(
      item(triageChanged(input(one(ADR, ADR.replace('`3`', '`5`')))), 'adr'),
    ).not.toHaveProperty('alternatives');
  });

  it('names the file git read an ADR as renamed from or to (cmd.triage-work-renames)', () => {
    const t = triageChanged(
      input({
        files: [
          { path: 'docs/adr/0003-restarts.md', base: ADR, head: undefined },
          { path: 'docs/adr/0007-restarts.md', base: undefined, head: ADR },
        ],
        work: facts({
          renames: new Map([['docs/adr/0003-restarts.md', 'docs/adr/0007-restarts.md']]),
        }),
      }),
    );
    expect(item(t, 'adr', 'docs/adr/0003-restarts.md')).toMatchObject({
      renamedTo: 'docs/adr/0007-restarts.md',
    });
    expect(item(t, 'adr', 'docs/adr/0003-restarts.md')).not.toHaveProperty('suggested');
    expect(
      t.work.filter((w) => 'adr' in w && w.adr === 'docs/adr/0003-restarts.md' && 'suggested' in w),
    ).toEqual([]);
    expect(item(t, 'adr', 'docs/adr/0007-restarts.md')).toMatchObject({
      renamedFrom: 'docs/adr/0003-restarts.md',
    });
  });

  describe('an ADR that only moved (question 240, cmd.triage-citing-rules)', () => {
    const MOVED = [
      '# ADR 0003: Restarts',
      '',
      '- **Status:** Accepted',
      '',
      '## Decision',
      '',
      '### 1. Restart',
      '',
      'Restart up to `3` times.',
      '',
      '### 2. Give up',
      '',
      'Then stop.',
      '',
    ].join('\n');
    const NOW = MOVED.replace('# ADR 0003', '# ADR 0004');
    const GONE = '# ADR 0005: Gone\n\n## Decision\n\n### 1. Drop\n\nDrop `x`.\n';
    const OTHER =
      '# ADR 0006: Other\n\n## Decision\n\n### 1. Keep\n\nKeep `1`.\n\n### 2. Log\n\nLog it.\n';
    const rules = [
      // Its one ref is a bare number with a repoint item: it leaves `rules`.
      rule('m.bare', 'adr/3#1-restart'),
      // A ref naming the old file has no repoint item, and fails check until repointed.
      rule('m.file', 'adr/0003-restarts#2-give-up'),
      // Cites the deleted ADR too, which needs every citing rule in full.
      { id: 'm.both', events: [ev('adr/3#2-give-up'), ev('adr/5#1-drop')] },
      // A second ref to the moved ADR already names the new file: no repoint item for it.
      { id: 'm.new', events: [ev('adr/3#1-restart'), ev('adr/0004-restarts#2-give-up')] },
      // A repointed bare ref, and a ref naming the old file with no repoint item.
      { id: 'm.mix', events: [ev('adr/3#1-restart'), ev('adr/0003-restarts#2-give-up')] },
      rule('g.gone', 'adr/5#1-drop'),
      rule('c.keep', 'adr/6#1-keep'),
      rule('c.log', 'adr/6#2-log'),
    ];
    const listFor = (now: string) =>
      triageChanged(
        input({
          rules,
          files: [
            { path: 'docs/adr/0003-restarts.md', base: MOVED, head: undefined },
            { path: 'docs/adr/0004-restarts.md', base: undefined, head: now },
            { path: 'docs/adr/0005-gone.md', base: GONE, head: undefined },
            { path: 'docs/adr/0006-other.md', base: OTHER, head: OTHER.replace('`1`', '`2`') },
          ],
          work: facts({
            renames: new Map([['docs/adr/0003-restarts.md', 'docs/adr/0004-restarts.md']]),
            repoints: [
              toMoved('m.bare', 0, 'adr/3#1-restart'),
              toMoved('m.both', 0, 'adr/3#2-give-up'),
              toMoved('m.new', 0, 'adr/3#1-restart'),
              toMoved('m.mix', 0, 'adr/3#1-restart'),
            ],
          }),
        }),
      );

    it('lists a rule in full only where an item needs it', () => {
      const t = listFor(NOW);
      expect(t.rules.map((r) => r.id).toSorted()).toEqual(
        ['c.keep', 'g.gone', 'm.both', 'm.file', 'm.mix', 'm.new'].toSorted(),
      );
      expect(t.candidates.map((r) => r.id)).toEqual(['c.log']);
      // The moved ADR's item keeps every id: the full ones in `rules`, the others apart.
      expect(item(t, 'adr', 'docs/adr/0003-restarts.md')).toMatchObject({
        rules: ['m.new', 'm.mix', 'm.file', 'm.both'],
        candidates: [],
        repointed: ['m.bare'],
      });
      expect(item(t, 'adr', 'docs/adr/0004-restarts.md')).toMatchObject({ rules: ['m.new'] });
      expect(item(t, 'adr', 'docs/adr/0004-restarts.md')).not.toHaveProperty('repointed');
      // Deleted and changed ADRs keep their scope as before.
      expect(item(t, 'adr', 'docs/adr/0005-gone.md')).toMatchObject({
        rules: ['m.both', 'g.gone'],
      });
      expect(item(t, 'adr', 'docs/adr/0006-other.md')).toMatchObject({
        rules: ['c.keep'],
        candidates: ['c.log'],
      });
      // Every id an item puts in `rules` or `candidates` has its record there.
      const listed = new Set([...t.rules, ...t.candidates].map((r) => r.id));
      for (const w of t.work)
        if (w.item === 'adr')
          for (const id of [...w.rules, ...w.candidates]) expect(listed).toContain(id);
    });

    it('keeps every rule in full when the ADR moved and changed', () => {
      for (const now of [
        NOW.replace('**Status:** Accepted', '**Status:** Superseded'),
        NOW.replace('`3`', '`5`'),
        NOW.replace('Restarts', 'Retries'),
      ]) {
        const t = listFor(now);
        expect(t.rules.map((r) => r.id)).toContain('m.bare');
        expect(t.work.filter((w) => 'repointed' in w)).toEqual([]);
      }
    });

    it('reads a move as a change past a cosmetic edit or a new number in the title', () => {
      expect(movedOnly(MOVED, NOW, NO_NAMES)).toBe(true);
      expect(movedOnly(MOVED, NOW.replace('Then stop.', 'Then  stop.'), NO_NAMES)).toBe(true);
      expect(movedOnly(MOVED, NOW.replace('Then stop.', 'Then halt.'), NO_NAMES)).toBe(false);
      expect(movedOnly(MOVED, NOW.replace('Accepted', 'Rejected'), NO_NAMES)).toBe(false);
      expect(movedOnly(MOVED, `---\ntags: [a]\n---\n${NOW}`, NO_NAMES)).toBe(false);
      // A Status edit, even a cosmetic one, and an acceptance line.
      expect(movedOnly(MOVED, NOW.replace('Accepted', 'accepted'), NO_NAMES)).toBe(false);
      const proposed = `${MOVED}\n## Consequences\n\nProposed 2026-01-01, waiting for review.\n`;
      const accepted = `${NOW}\n## Consequences\n\nAccepted 2026-01-02 (#5).\n`;
      expect(movedOnly(proposed, accepted, NO_NAMES)).toBe(false);
      // The title is the first `# ` line after the front matter, not a YAML comment in it.
      const yaml = '---\n# c 1\ntags: [a]\n---\n';
      expect(movedOnly(`${yaml}${MOVED}`, `${yaml}${NOW}`, NO_NAMES)).toBe(true);
    });

    it('reads a bare ref by the file it named at the base, not by the number now', () => {
      // 0003-a moved to 0004-a and 0004-b to 0005-b, both only moved. `adr/4#1-b` meant
      // 0004-b at the base; read by its number now, it would cite 0004-a and leave `rules`.
      const a = '# ADR 0003: A\n\n## Decision\n\n### 1. A\n\nDo a.\n\nRules: `r.r`\n';
      const b = '# ADR 0004: B\n\n## Decision\n\n### 1. B\n\nDo b.\n';
      const t = triageChanged(
        input({
          rules: [rule('r.r', 'adr/4#1-b')],
          files: [
            { path: 'docs/adr/0003-a.md', base: a, head: undefined },
            { path: 'docs/adr/0004-a.md', base: undefined, head: a.replace('0003', '0004') },
            { path: 'docs/adr/0004-b.md', base: b, head: undefined },
            { path: 'docs/adr/0005-b.md', base: undefined, head: b.replace('0004', '0005') },
          ],
          keysAt: new Map([[eventAt('r.r', 0), ['0004-b#1-b', '0005-b#1-b']]]),
          work: facts({
            renames: new Map([
              ['docs/adr/0003-a.md', 'docs/adr/0004-a.md'],
              ['docs/adr/0004-b.md', 'docs/adr/0005-b.md'],
            ]),
            repoints: [
              {
                rule: 'r.r',
                event: { index: 0, type: 'decided', date: '2026-11-03' },
                ref: 'adr/4#1-b',
                to: 'adr/0005-b#1-b',
                deleted: false,
              },
            ],
          }),
        }),
      );
      expect(t.rules.map((r) => r.id)).toEqual(['r.r']);
      // 0004-b's item, whose ref it is, points to the rule in full too.
      for (const adr of ['docs/adr/0004-a.md', 'docs/adr/0004-b.md']) {
        expect(item(t, 'adr', adr)).toMatchObject({ rules: ['r.r'] });
        expect(item(t, 'adr', adr)).not.toHaveProperty('repointed');
      }
    });
  });

  it('lists the conventions and the commits once, and items name their commits by short sha (cmd.triage-work-conventions, cmd.triage-work-commits)', () => {
    const t = triageChanged(input({ ...one(ADR, ADR.replace('`3`', '`5`')), work: facts() }));
    expect(t.conventions).toEqual(facts().conventions);
    expect(t.commits).toEqual({
      aaaaaaaaaaaa: { date: '2026-12-01', subject: 'restarts (#4)', pr: '#4', files: ['x'] },
    });
    expect(t.work.map((w) => ('commits' in w ? w.commits : undefined))).toEqual([
      ['aaaaaaaaaaaa'],
      ['aaaaaaaaaaaa'],
    ]);
  });

  it('lists each old and new ref to repoint once, naming its rules and events (cmd.triage-work-repoint)', () => {
    const ref = { ref: 'adr/7#2-give-up', to: 'adr/0003-old#2-give-up', deleted: true };
    const other = { ...ref, to: 'adr/0009-new#2-give-up', deleted: false };
    const repoints = [
      { ...eventOf('sup.stop', 0), ...ref },
      { ...eventOf('sup.other', 1), ...other },
      { ...eventOf('sup.stop', 2), ...ref },
      { ...eventOf('ops.alert', 0), ...ref },
      // The same two refs with another flag are another item: the agent acts on the flag.
      { ...eventOf('ops.alert', 1), ...ref, deleted: false },
    ];
    const t = triageChanged(
      input({ ...one(ADR, ADR.replace('`3`', '`5`')), work: facts({ repoints }) }),
    );
    expect(t.work.filter((w) => w.item === 'repoint')).toEqual([
      { item: 'repoint', ...ref, events: { 'sup.stop': [0, 2], 'ops.alert': [0] } },
      { item: 'repoint', ...other, events: { 'sup.other': [1] } },
      { item: 'repoint', ...ref, deleted: false, events: { 'ops.alert': [1] } },
    ]);
  });

  it("lists a commit's first 20 file names and counts the rest (cmd.triage-work-commits)", () => {
    // The ADR is past the 20th name, and its items still name the commit.
    const files = [
      ...Array.from({ length: 20 }, (_, i) => `a/${String(i).padStart(2, '0')}.ts`),
      'docs/adr/0007-restarts.md',
      'src/z.ts',
    ];
    const t = withFiles(files);
    expect(t.commits).toEqual({
      aaaaaaaaaaaa: {
        date: '2026-12-01',
        subject: 'big (#4)',
        pr: '#4',
        files: files.slice(0, 20),
        moreFiles: 2,
      },
    });
    expect(item(t, 'adr')).toMatchObject({ commits: ['aaaaaaaaaaaa'] });
    const twenty = withFiles(files.slice(1, 21)).commits['aaaaaaaaaaaa'];
    expect(twenty?.files).toHaveLength(20);
    expect(twenty).not.toHaveProperty('moreFiles');
  });

  it('prints what the opening looks up, and of each ADR only what an update needs (cmd.triage-opening-facts, cmd.triage-changed-adr-fields)', () => {
    const t = triageChanged(input({ rules: kindRules, ...one(KINDS, KINDS_NOW), work: facts() }));
    const json = changedJson(t, OPENING);
    expect(Object.keys(json)).toEqual([
      'version',
      'cli',
      'folder',
      'config',
      'state',
      'base',
      'notes',
      'earlyStop',
      'rules',
      'candidates',
      'conventions',
      'commits',
      'adrs',
      'work',
    ]);
    expect(json).toMatchObject(OPENING);
    // Every change has its item, a removed unit's too; `adrs` lists the units still there.
    const kinds = json.work.flatMap((w) =>
      w.item === 'unit' ? [{ name: w.unit, kind: w.kind }] : [],
    );
    expect(new Set(kinds.map((k) => k.kind))).toEqual(
      new Set(['changed', 'reworded', 'cosmetic', 'added', 'removed']),
    );
    const [a] = json.adrs;
    expect(Object.keys(a!)).toEqual(['file', 'number', 'status', 'units', 'unparsed']);
    expect(a!.status).toBe('Accepted');
    const still = kinds.filter((k) => k.kind !== 'removed');
    expect(a!.units.map((u) => u.name)).toEqual(still.map((k) => k.name));
    a!.units.forEach((u, i) => {
      expect(u.anchor).toMatch(/^\d-/);
      expect('facts' in u).toBe(['added', 'changed'].includes(still[i]!.kind));
    });
    // An ADR no longer there has no unit left to cite.
    const gone = changedJson(triageChanged(input(one(ADR, undefined))), OPENING);
    expect(gone.adrs[0]!.units).toEqual([]);
    expect(gone.work.filter((w) => w.item === 'unit')).toHaveLength(2);
  });

  it("counts facts in the unit's own text, and marks the bears-on ids (cmd.triage-changed-adr-fields)", () => {
    const base = [
      '# ADR 0007: Restarts',
      '',
      '## Decision',
      '',
      '### 1. Restart',
      '',
      'Restart up to `3` times.',
      '',
      '#### Amended 2026-11-04: backoff',
      '',
      'Wait `10` ms first.',
      '',
      '### 2. Stop',
      '',
      'Stop after `4` tries.',
      '',
      'Rules: `sup.stop`',
      '',
      'Rules: (bears on) `sup.restart-limit`',
      '',
    ].join('\n');
    const head = base.replace('`3`', '`5`').replace('`10`', '`20`').replace('`4`', '`6`');
    const json = changedJson(triageChanged(input(one(base, head))), OPENING);
    const units = json.adrs[0]!.units;
    expect(units).toHaveLength(3);
    // Each fact is the line its item's diff changes, wherever the unit starts in the file; the
    // amendment inside decision 1 is counted in its own entry only.
    for (const u of units) {
      expect(u.facts).toEqual([3]);
      const w = json.work.find((x) => x.item === 'unit' && x.unit === u.name);
      expect(w).toHaveProperty('diff', expect.stringContaining('+3 @@'));
    }
    expect(units.map((u) => [u.rules, u.bearsOn])).toEqual([
      [[], undefined],
      [[], undefined],
      [['sup.stop', 'sup.restart-limit'], ['sup.restart-limit']],
    ]);
  });

  it('prints each candidate on a line of its own (cmd.triage-changed-one-item-a-line)', () => {
    const t = triageChanged(input(one(ADR, ADR.replace('`3`', '`5`'))));
    expect(t.candidates).toHaveLength(1);
    expect(printOneItemALine(t)).toContain(
      '\n"candidates":[\n{"id":"sup.stop","statement":null,"status":null}\n],\n',
    );
  });

  it("cites a rule's proposed ref when it has no decided event (question 234, cmd.triage-work-cite)", () => {
    const proposed = {
      id: 'sup.draft',
      events: [
        { type: 'proposed', date: '2026-11-01', ref: 'adr/0007#2-give-up', why: 'x' },
        { type: 'built', date: '2026-11-02', ref: '#3', why: 'y' },
      ],
    };
    // Proposed under one ref, then decided under another: the decided ref wins.
    const both = {
      id: 'sup.both',
      events: [
        { type: 'proposed', date: '2026-11-01', ref: 'adr/0007#2-give-up', why: 'x' },
        { type: 'decided', date: '2026-11-04', ref: 'adr/0007#1-restart', why: 'y' },
      ],
    };
    const head = ADR.replace('**Status:** Accepted', '**Status:** Accepted 2026-12-16 (#5).');
    const t = triageChanged(
      input({ rules: [...input().rules, proposed, both], ...one(ADR, head) }),
    );
    expect(item(t, 'adr')).toMatchObject({
      cite: {
        'sup.restart-limit': 'adr/0007#1-restart',
        'sup.stop': 'adr/7#2-give-up',
        'sup.draft': 'adr/0007#2-give-up',
        'sup.both': 'adr/0007#1-restart',
      },
    });
  });

  it('gives front-matter items to changed ADRs only (cmd.triage-work-outside-text)', () => {
    const fronted = `---\ntags: [restarts]\n---\n${ADR}`;
    for (const [base, head] of [
      [undefined, fronted],
      [fronted, undefined],
    ] as const)
      expect(item(triageChanged(input(one(base, head))), 'frontMatter')).toBeUndefined();
    expect(item(triageChanged(input(one(ADR, fronted))), 'frontMatter')).toBeDefined();
  });

  it('reads the last (#N) of a subject as the PR (cmd.triage-work-commits)', () => {
    // As `git log --name-only --format=%x00%H%x09%ad%x09%s` prints it.
    const log = [
      '\u00001111111111112222\t2026-12-01\tRevert "a (#3)" (#7)',
      '',
      'docs/adr/0007-restarts.md',
      'src/a.ts',
      '',
      '\u0000aaaaaaaaaaaabbbb\t2026-11-30\tno pr here',
      '',
      'docs/adr/0007-restarts.md',
      '',
    ].join('\n');
    const { commits, byFile } = commitsSince({ run: () => log }, 'base');
    expect([...commits]).toEqual([
      [
        '111111111111',
        {
          date: '2026-12-01',
          subject: 'Revert "a (#3)" (#7)',
          pr: '#7',
          files: ['docs/adr/0007-restarts.md', 'src/a.ts'],
        },
      ],
      [
        'aaaaaaaaaaaa',
        {
          date: '2026-11-30',
          subject: 'no pr here',
          pr: null,
          files: ['docs/adr/0007-restarts.md'],
        },
      ],
    ]);
    expect(byFile.get('docs/adr/0007-restarts.md')).toEqual(['111111111111', 'aaaaaaaaaaaa']);
  });

  it('leaves prerelease tags out of the target placeholder (cmd.triage-work-conventions)', () => {
    expect(targetPlaceholder(tags(['v0.3.0', 'v0.5.0-next.1', 'v0.4.2', 'other']))).toBe('0.5.0');
    expect(targetPlaceholder(tags(['1.9.0', '1.10.0']))).toBe('1.11.0');
    expect(targetPlaceholder(tags(['v0.5.0-next.1']))).toBe('0.1.0');
  });

  it('prints one item a line, and parses back to the same object (cmd.triage-changed-one-item-a-line)', () => {
    const t = triageChanged(input({ rules: kindRules, ...one(KINDS, KINDS_NOW), work: facts() }));
    const json = changedJson(t, OPENING);
    const text = printOneItemALine(json);
    expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(json)));
    const lines = text.split('\n');
    expect(lines[0]).toBe('{');
    expect(lines[1]).toBe('"version":3,');
    expect(lines.filter((l) => l.startsWith('{"item":'))).toHaveLength(t.work.length);
    expect(lines.filter((l) => l.startsWith('{"id":'))).toHaveLength(t.rules.length);
    expect(lines.filter((l) => l.startsWith('{"file":'))).toHaveLength(t.adrs.length);
    expect(lines).toContain(
      '"aaaaaaaaaaaa":{"date":"2026-12-01","subject":"restarts (#4)","pr":"#4","files":["x"]}',
    );
    expect(text).not.toMatch(/^ /m);
    expect(printOneItemALine(triageChanged(input({ base: null })))).toContain('\n"work":[]\n}\n');
  });
});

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
    expect(t).toMatchObject({ version: 3 });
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

/** A field of a parsed JSON object, or `undefined`. */
const field = (o: unknown, k: string): unknown =>
  typeof o === 'object' && o !== null ? Reflect.get(o, k) : undefined;

const readJson = (root: string, file: string): unknown =>
  JSON.parse(readFileSync(join(root, file), 'utf8'));

/** A matcher for a string holding `part`. */
const holding = (part: string): unknown => expect.stringContaining(part);

describe('archeion triage on a repo for the update (ADR 0012)', () => {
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
    expect(JSON.parse(json)).toMatchObject({ version: 3, earlyStop: true });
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
    const { root, out, commit } = await recorded();
    commit('docs/adr/0002-public-api.md', '`/v1/`', '`/v2/`');
    const t: unknown = JSON.parse(await out(['triage', '--json', '--changed']));
    expect(t).toMatchObject({
      version: 3,
      earlyStop: false,
      adrs: [
        {
          file: 'docs/adr/0002-public-api.md',
          units: [
            { name: 'decision 1', anchor: '1-versioned-paths', rules: ['api.versioned-paths'] },
          ],
        },
      ],
      rules: [{ id: 'api.versioned-paths' }],
      candidates: [{ id: 'api.error-codes' }],
      work: [
        { item: 'adr', adr: 'docs/adr/0002-public-api.md' },
        {
          item: 'unit',
          unit: 'decision 1',
          diff: holding('+Every endpoint lives under `/v2/`.'),
          suggested: 'amended',
        },
      ],
    });
    expect(field(t, 'cli')).toBe(packageInfo().version);
    expect(field(t, 'folder')).toBe('.archeion');
    expect(field(t, 'config')).toEqual(readJson(root, '.archeion/archeion.json'));
    expect(field(t, 'state')).toEqual(readJson(root, '.archeion/state.json'));
    // The full output has none of these, nor the work list (ADR 0013, decision 5).
    const full: unknown = JSON.parse(await out(['triage', '--json']));
    for (const k of ['cli', 'folder', 'config', 'state', 'work'])
      expect(full).not.toHaveProperty(k);
    // The text sits on the item, not on the change (cmd.triage-unit-text).
    expect(JSON.stringify(field(t, 'adrs'))).not.toContain('textAtBase');
    expect(await out(['triage'])).not.toContain(LINE);
  });

  it('prints no list and names state.json when it is not JSON (cmd.triage-opening-facts)', async () => {
    const { root, out } = await recorded();
    writeFileSync(join(root, '.archeion/state.json'), '{ "commit": ');
    const errors: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((s) => void errors.push(String(s)));
    expect(await out(['triage', '--json', '--changed'], 1)).toBe('');
    // Outside a git repo only the opening facts read it.
    rmSync(join(root, '.git'), { recursive: true, force: true });
    expect(await out(['triage', '--json', '--changed'], 1)).toBe('');
    expect(errors).toEqual([
      holding("archeion: state.json: isn't JSON: "),
      holding("archeion: state.json: isn't JSON: "),
    ]);
  });

  it('gives the path of a folder the repo moved (cmd.triage-opening-facts)', async () => {
    const { root, out } = await recorded();
    mkdirSync(join(root, 'tools'));
    renameSync(join(root, '.archeion'), join(root, 'tools/my registry'));
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'move the registry');
    const t: unknown = JSON.parse(await out(['triage', '--json', '--changed']));
    expect(field(t, 'folder')).toBe('tools/my registry');
    expect(field(t, 'config')).toEqual(readJson(root, 'tools/my registry/archeion.json'));
    expect(field(t, 'state')).toEqual(readJson(root, 'tools/my registry/state.json'));
  });

  it("gives the folder from its own repo's root when --root names one in another repo (cmd.triage-opening-facts)", async () => {
    const { root, out } = await recorded();
    process.chdir(mkdtempSync(join(tmpdir(), 'archeion-elsewhere-')));
    const args = ['triage', '--json', '--changed', '--root', join(root, '.archeion')];
    const t: unknown = JSON.parse(await out(args));
    expect(field(t, 'folder')).toBe('.archeion');
    expect(field(t, 'state')).toEqual(readJson(root, '.archeion/state.json'));
    expect(field(t, 'base')).not.toBeNull();
  });

  it('still lists the conventions when there is no base, in a repo with no commit (cmd.triage-changed-no-base)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-triage-'));
    cpSync(join(import.meta.dirname, '../fixtures/demo'), root, { recursive: true });
    git(root, 'init', '-q', '-b', 'main');
    process.chdir(root);
    try {
      let text = '';
      vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
        text += String(s);
        return true;
      });
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      expect(await run(['build'])).toBe(0);
      text = '';
      expect(await run(['triage', '--json', '--changed'])).toBe(0);
      const t: unknown = JSON.parse(text);
      expect(t).toMatchObject({
        base: null,
        state: null,
        conventions: { target: '0.1.0', concepts: [{ id: 'storage' }, { id: 'api' }] },
        rules: [],
        candidates: [],
        adrs: [],
        work: [],
      });
      expect(field(t, 'commits')).toEqual({});
    } finally {
      process.chdir(cwd);
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('reads the commits, the target, renames and refs to repoint from local git, and prints one item a line (cmd.triage-work-commits, cmd.triage-work-repoint)', async () => {
    const { root, out } = await recorded();
    git(root, 'tag', 'v0.3.0');
    // A renumber that leaves the old number empty still gets repoint items (question 232).
    git(root, 'mv', 'docs/adr/0002-public-api.md', 'docs/adr/0009-public-api.md');
    git(root, 'commit', '-q', '-m', 'docs: renumber the API ADR (#12)');
    const sha = git(root, 'rev-parse', 'HEAD').trim().slice(0, 12);
    const text = await out(['triage', '--json', '--changed']);
    const t: unknown = JSON.parse(text);
    expect(t).toMatchObject({
      conventions: { target: '0.4.0', concepts: [{ id: 'storage' }, { id: 'api' }] },
      commits: {
        [sha]: {
          subject: 'docs: renumber the API ADR (#12)',
          pr: '#12',
          files: ['docs/adr/0002-public-api.md', 'docs/adr/0009-public-api.md'],
        },
      },
    });
    const listed = field(t, 'work');
    const work = Array.isArray(listed) ? (listed as unknown[]) : [];
    expect(work).toContainEqual(
      expect.objectContaining({
        item: 'adr',
        adr: 'docs/adr/0002-public-api.md',
        change: 'removed',
        renamedTo: 'docs/adr/0009-public-api.md',
        commits: [sha],
      }),
    );
    // A renamed ADR's items suggest nothing: the repoint items say what to do (question 233).
    expect(
      work.filter(
        (w) =>
          field(w, 'adr') === 'docs/adr/0002-public-api.md' && field(w, 'suggested') !== undefined,
      ),
    ).toEqual([]);
    expect(
      work.filter(
        (w) => field(w, 'adr') === 'docs/adr/0002-public-api.md' && field(w, 'item') === 'unit',
      ),
    ).toHaveLength(2);
    expect(work).toContainEqual(
      expect.objectContaining({ item: 'adr', renamedFrom: 'docs/adr/0002-public-api.md' }),
    );
    expect(work.filter((w) => field(w, 'item') === 'repoint')).toEqual([
      {
        item: 'repoint',
        events: { 'api.versioned-paths': [0] },
        ref: 'adr/0002#1-versioned-paths',
        to: 'adr/0009-public-api#1-versioned-paths',
        deleted: false,
      },
      expect.objectContaining({
        events: { 'api.error-codes': [0] },
        to: 'adr/0009-public-api#2-errors-carry-a-code',
      }),
    ]);
    // One item a line, no indentation; the full output keeps two spaces (question 230).
    const lines = text.split('\n');
    expect(lines.filter((l) => l.startsWith('{"item":'))).toHaveLength(work.length);
    expect(text).not.toMatch(/^ /m);
    expect(await out(['triage', '--json'])).toMatch(/^\{\n {2}"version": 3,\n/);
  });
});
