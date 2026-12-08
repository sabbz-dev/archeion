import { describe, expect, it } from 'vitest';
import { boardData, readBoardSources, renderBoard, renderReadme } from './build.ts';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatNotes, pageName, parseConfig, useWorkspace } from './config.ts';
import {
  buildModel,
  buildSources,
  codePaths,
  deriveLinks,
  healthChecks,
  historyOf,
  keywordEdges,
  keywordGraph,
  keywordNeighbours,
  keywordRules,
  layoutKeywords,
  pointsOf,
  sectionsOf,
  sourceFlows,
  sourceOf,
  symbolsOf,
} from './model.ts';
import {
  adrFileNumber,
  readAdr,
  readAnchors,
  readRulesLines,
  slug,
  unruledSections,
} from './adr.ts';
import { checkRegistry, checkRules, type CheckInput } from './check.ts';
import { CHECK_IDS } from './ids.ts';
import {
  type Adr,
  compareVersions,
  isRemoved,
  parseAdr,
  parseRef,
  refLabel,
  refUrl,
  readAdrs,
  readRegistry,
  readSources,
  REF_KINDS,
  type Sources,
  sourceName,
  sourceProblems,
  rulesOf,
  rulesIn,
  type Registry,
  type Rule,
} from './registry.ts';
import { inDateOrder, ship } from './ship.ts';

const ADR_7 = `# ADR 0007: Bus worker supervision

## Decision

### 1. Supervise the bus like an isolate

Rules: \`sup.restart-limit\`

### Amended: the restart limit is a default (2026-11-20)

\`\`\`md
## Not a heading
\`\`\`

Rules: \`sup.restart-limit\`

## Consequences

## Consequences
`;

type Raw = Record<string, unknown>;

/** A fixture object as plain JSON, for edits the types wouldn't allow. */
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

function raw(v: unknown): Raw {
  if (!isRaw(v)) throw new Error('not an object');
  return v;
}

/** Adds an event to a rule's own list. */
function pushEvent(r: Raw, e: Raw): void {
  const list: unknown = r['events'];
  if (!Array.isArray(list)) throw new Error('no events');
  (list as unknown[]).push(e);
}

/** A rule's events as plain JSON. */
function evs(r: Raw): Raw[] {
  const list: unknown = r['events'];
  if (!Array.isArray(list)) throw new Error('no events');
  return (list as unknown[]).map(raw);
}

function pushConcept(reg: Registry, c: unknown): void {
  if (!Array.isArray(reg.concepts)) throw new Error('no concepts');
  (reg.concepts as unknown[]).push(c);
}

const concepts = [
  { id: 'supervision', prefix: 'sup', name: 'Supervision', description: 'Restarts.', order: 1 },
  { id: 'durability', prefix: 'dur', name: 'Durability', description: 'Storage.', order: 2 },
];

function rules(): { sup: Rule[]; dur: Rule[] } {
  return {
    sup: [
      {
        id: 'sup.restart-limit',
        statement: 'The bus worker restarts at most `maxRestarts` times in `withinMs`.',
        status: 'active',
        values: ['3 restarts', '60 000 ms'],
        knob: '`KernelConfig.supervisor`',
        code: ['packages/host/src/kernel.ts'],
        since: '0.1.0',
        related: ['sup.short-runs'],
        events: [
          {
            type: 'decided',
            date: '2026-11-03',
            ref: 'adr/0007#1-supervise-the-bus-like-an-isolate',
            why: 'Same as isolates.',
          },
          {
            type: 'clarified',
            date: '2026-11-20',
            ref: 'adr/0007#amended-the-restart-limit-is-a-default-2026-11-20',
            why: 'A default, not a fixed limit.',
            prev: 'Read as a fixed 3 in 60 s.',
          },
          { type: 'shipped', date: '2026-11-23', ref: 'v0.1.0', why: 'First released in 0.1.0.' },
        ],
      },
      {
        id: 'sup.short-runs',
        statement: 'A crash after a short healthy run counts.',
        status: 'decided',
        target: '0.2.0',
        events: [
          {
            type: 'decided',
            date: '2026-11-24',
            ref: 'adr/0007#decision',
            why: 'Slow loops never failed.',
          },
          { type: 'built', date: '2026-11-24', ref: '#430', why: 'Merged on main.' },
        ],
      },
    ],
    dur: [
      {
        id: 'dur.no-replicas',
        statement: 'We don’t run replicated bus workers.',
        status: 'rejected',
        events: [
          {
            type: 'rejected',
            date: '2026-11-03',
            ref: 'adr/0007#consequences',
            why: 'Why not replicas? Same failure domain.',
          },
        ],
      },
    ],
  };
}

function registry(r = rules()): Registry {
  return {
    concepts: structuredClone(concepts),
    files: [
      { path: 'docs/rules/supervision.json', concept: 'supervision', data: r.sup },
      { path: 'docs/rules/durability.json', concept: 'durability', data: r.dur },
    ],
  };
}

const adrs = (): Map<string, Adr> =>
  new Map([['0007', parseAdr('0007-bus-worker-supervision.md', ADR_7)!]]);

/** ADR 0007 and a second file with the same number (ADR 0003, amended 2026-12-04). */
const twins = (): Map<string, Adr> =>
  new Map([
    ['0007-bus-worker-supervision.md', parseAdr('0007-bus-worker-supervision.md', ADR_7)!],
    ['0007-other.md', parseAdr('0007-other.md', '# Other\n\n## Decision\n')!],
  ]);

/** The README a sound registry would have; malformed ones fail before the README is compared. */
function safeReadme(reg: Registry, a: Map<string, Adr>): string | undefined {
  try {
    return renderReadme(reg, a);
  } catch {
    return undefined;
  }
}

function input(reg: Registry, over: Partial<CheckInput> = {}): CheckInput {
  const a = over.adrs ?? adrs();
  return {
    reg,
    adrs: a,
    exists: () => true,
    readme: safeReadme(reg, a),
    version: '0.2.0-next.3',
    ...over,
  };
}

const messages = (inp: CheckInput): string[] =>
  checkRules(inp).map((p) => `${p.file}: ${p.message}`);

/** Mutates the first event of the first supervision rule and returns the check's messages. */
const ev = (change: (e: Raw) => void): string[] => withRule((r) => change(evs(r)[0]!));

/** The first supervision rule as an active repo rule, then `change`; the check's messages. */
const repo = (change: (r: Raw) => void): string[] =>
  withRule((r) => {
    r['repo'] = true;
    delete r['since'];
    const list: unknown = r['events'];
    if (Array.isArray(list)) list.pop();
    pushEvent(r, { type: 'built', date: '2026-11-24', ref: '#483', why: 'Merged.' });
    change(r);
  });

/** Mutates the first supervision rule (or the one at `i`) and returns the check's messages. */
function withRule(change: (r: Raw) => void, i = 0): string[] {
  const r = rules();
  change(raw(r.sup[i]));
  return messages(input(registry(r)));
}

/** The `"corrects"` problems for a corrected (or other) event added to the first rule. */
const corrected = (corrects: unknown, type = 'corrected'): string[] =>
  withRule((r) =>
    pushEvent(r, {
      type,
      date: '2026-12-01',
      ref: 'adr/0007#1-supervise-the-bus-like-an-isolate',
      why: 'The decided event was recorded on the wrong day.',
      corrects,
    }),
  ).filter((m) => m.includes('"corrects"'));

describe('registry helpers', () => {
  it('slugs headings the way GitHub does', () => {
    expect(slug('1. Supervise the bus like an isolate')).toBe(
      '1-supervise-the-bus-like-an-isolate',
    );
    expect(slug('Amended: the restart limit is a default (2026-11-20)')).toBe(
      'amended-the-restart-limit-is-a-default-2026-11-20',
    );
    expect(slug("The host's `kernel.watch` (amended)")).toBe('the-hosts-kernelwatch-amended');
    expect(slug('[A link](x.md) and **bold**')).toBe('a-link-and-bold');
  });

  it('reads anchors outside fences, numbering repeats', () => {
    const a = readAnchors(ADR_7);
    expect(a.has('not-a-heading')).toBe(false);
    expect(a.has('consequences')).toBe(true);
    expect(a.has('consequences-1')).toBe(true);
  });

  it('reads CRLF files the same as LF ones', () => {
    const md =
      '# ADR\n\n## Changelog\n\n* 2019-11-06: Draft\n\n## Decision\n\n### One\n\nRules: `a.b`\n';
    const crlf = md.replaceAll('\n', '\r\n');
    expect(readAdr(crlf)).toEqual(readAdr(md));
    expect(readRulesLines(crlf)).toEqual(['a.b']);
  });

  it('skips Rules: lines in code fences, and reads indented ones', () => {
    expect(readRulesLines('```md\nRules: `x.y`\n```\n   Rules: `a.b`\n')).toEqual(['a.b']);
  });

  it('finds numbered decisions with no Rules: line', () => {
    const md = [
      '# ADR 0030: X',
      '## Decision',
      '1. **First.** Text.',
      '',
      '   Rules: `sup.a`',
      '2. **Second.** Text.',
      '   ```md',
      '   Rules: `sup.b`',
      '   ```',
      '3. **Third.**',
      '### Amended: a change (2026-12-01)',
      'Text.',
      '## Consequences',
      '1. Not a decision.',
    ].join('\n');
    expect(unruledSections(md)).toEqual([
      'amendment "Amended: a change (2026-12-01)"',
      'decision 2',
      'decision 3',
    ]);
    // Inside a heading, the items are that heading's unit, whose Rules: line is item 1's.
    const grouped = md.replace('## Decision', '## Decision\n### One part');
    expect(unruledSections(grouped)).toEqual(['amendment "Amended: a change (2026-12-01)"']);
  });

  it('counts numbered ### headings as decisions when an ADR uses them', () => {
    const md = [
      '## Decision',
      '### 1. Supervise',
      '1. A step, not a decision.',
      'Rules: `sup.a`',
      '### 2. Durability',
      'Text.',
      '### Amended: x (2026-11-20)',
      'Rules: `sup.b`',
    ].join('\n');
    expect(unruledSections(md)).toEqual(['decision 2']);
  });

  it('counts a clarified heading like an amended one', () => {
    const md = [
      '## Decision',
      '### 1. Supervise',
      'Rules: `sup.a`',
      '### Clarified 2026-11-20: the limit is a default',
      'Text.',
      '### Clarified: wording (2026-11-21)',
      'Rules: `sup.b`',
      '## Clarifications, not under Decision',
      '### Clarified elsewhere',
      'Text.',
    ].join('\n');
    expect(unruledSections(md)).toEqual([
      'clarification "Clarified 2026-11-20: the limit is a default"',
      'clarification "Clarified elsewhere"',
    ]);
  });

  it('counts each ### section when there are no numbered decisions', () => {
    expect(
      unruledSections('## Decision\n### Ownership\nRules: `a.b`\n### Topics\nText.\n'),
    ).toEqual(['section "Topics"']);
  });

  it('reads Rules: lines', () => {
    expect(readRulesLines('x\nRules: `a.b`, `c.d-e`\nRules:`f.g`\n')).toEqual([
      'a.b',
      'c.d-e',
      'f.g',
    ]);
  });

  it('parses the three ref forms', () => {
    expect(parseRef('adr/0007#x-y')).toEqual({ kind: 'adr', number: '0007', anchor: 'x-y' });
    expect(parseRef('#390')).toEqual({ kind: 'issue', number: 390 });
    expect(parseRef('web#285')).toEqual({ kind: 'issue', repo: 'web', number: 285 });
    expect(parseRef('isoloop/isoloop#483')).toEqual({
      kind: 'issue',
      owner: 'isoloop',
      repo: 'isoloop',
      number: 483,
    });
    expect(parseRef('a/b/c#1')).toBeUndefined();
    const moved = parseRef('isoloop/isoloop#483')!;
    expect(refUrl(moved, new Map(), false)).toBe('https://github.com/isoloop/isoloop/issues/483');
    expect(refLabel(moved, new Map())).toBe('isoloop/isoloop#483');
    expect(parseRef('v0.1.0-next.12')).toEqual({ kind: 'tag', tag: 'v0.1.0-next.12' });
    // A repo whose tags have no `v` (amended 2026-12-06); nothing else reads as one.
    expect(parseRef('2.0.0')).toEqual({ kind: 'tag', tag: '2.0.0' });
    expect(refUrl(parseRef('2.0.0')!, new Map(), false)).toMatch(/\/releases\/tag\/2\.0\.0$/);
    expect(parseRef('2.0.0#12')).toEqual({ kind: 'issue', repo: '2.0.0', number: 12 });
    expect(parseRef('rfc/2.0.0#scope')).toMatchObject({ kind: 'source', name: '2.0.0' });
    expect(parseRef('2.0')).toBeUndefined();
    expect(parseRef('ADR 0007')).toBeUndefined();
    expect(parseRef('adr/0007')).toBeUndefined();
  });

  it('orders versions with prereleases below their release', () => {
    expect(compareVersions('0.2.0-next.3', '0.2.0')).toBe(-1);
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0);
    expect(compareVersions('0.1.1', '0.2.0')).toBe(-1);
    expect(compareVersions('0.2.0-next.10', '0.2.0-next.9')).toBe(1);
  });
});

describe('rules:check', () => {
  it('passes a sound registry', () => {
    expect(messages(input(registry()))).toEqual([]);
  });

  it('passes an empty registry', () => {
    const reg: Registry = {
      concepts: structuredClone(concepts),
      files: [
        { path: 'docs/rules/supervision.json', concept: 'supervision', data: [] },
        { path: 'docs/rules/durability.json', concept: 'durability', data: [] },
      ],
    };
    const a = new Map([['0007', parseAdr('0007-bus-worker-supervision.md', '# ADR 0007\n')!]]);
    expect(messages(input(reg, { adrs: a }))).toEqual([]);
  });

  it('fails on concepts that are broken', () => {
    const reg = registry();
    pushConcept(reg, {
      id: 'supervision',
      prefix: 'sup',
      name: 'X',
      description: 'Y',
      order: 3,
    });
    pushConcept(reg, { id: 'pools', prefix: 'Pool', name: 'Pools', order: 'x' });
    const m = messages(input(reg));
    expect(m).toContainEqual(expect.stringContaining('concept id "supervision" is used twice'));
    expect(m).toContainEqual(expect.stringContaining('prefix "sup" is used twice'));
    expect(m).toContainEqual(expect.stringContaining('"description" must be a non-empty string'));
    expect(m).toContainEqual(expect.stringContaining('"order" must be a number'));
    expect(m).toContainEqual(expect.stringContaining('must be lower-case letters and digits'));
    expect(m).toContainEqual(expect.stringContaining('concept "pools" has no file'));
  });

  it('fails on a file with no concept, bad JSON or no array', () => {
    const reg = registry();
    reg.files.push({ path: 'docs/rules/stray.json', concept: 'stray', data: [] });
    reg.files.push({
      path: 'docs/rules/bad.json',
      concept: 'bad',
      data: { parseError: 'Unexpected token' },
    });
    reg.files.push({ path: 'docs/rules/obj.json', concept: 'obj', data: {} });
    const m = messages(input(reg));
    expect(m).toContainEqual(expect.stringContaining('stray.json: no concept "stray"'));
    expect(m).toContainEqual(expect.stringContaining('bad.json: not valid JSON'));
    expect(m).toContainEqual(expect.stringContaining('obj.json: must be an array of rules'));
  });

  it('fails on a missing or mistyped field', () => {
    expect(withRule((r) => delete r['statement'])).toContainEqual(
      expect.stringContaining('"statement" must be'),
    );
    expect(withRule((r) => (r['status'] = 'done'))).toContainEqual(
      expect.stringContaining('"status" must be one of'),
    );
    expect(withRule((r) => (r['values'] = '3'))).toContainEqual(
      expect.stringContaining('"values" must be an array'),
    );
    expect(withRule((r) => (r['experimental'] = 'yes'))).toContainEqual(
      expect.stringContaining('"experimental" must be'),
    );
    expect(withRule((r) => (r['since'] = 'soon'))).toContainEqual(
      expect.stringContaining('"since" must be a version'),
    );
    expect(withRule((r) => (r['events'] = []))).toContainEqual(
      expect.stringContaining('"events" must be a non-empty'),
    );
    expect(withRule((r) => (r['colour'] = 'blue'))).toContainEqual(
      expect.stringContaining('unknown field "colour"'),
    );
  });

  it('fails on a bad id, an unknown prefix or the wrong file', () => {
    expect(withRule((r) => (r['id'] = 'Sup.Restart'))).toContainEqual(
      expect.stringContaining('id must be <prefix>.<kebab-case-slug>'),
    );
    expect(withRule((r) => (r['id'] = 'zzz.restart'))).toContainEqual(
      expect.stringContaining('prefix "zzz" isn\'t in'),
    );
    expect(withRule((r) => (r['id'] = 'dur.restart'))).toContainEqual(
      expect.stringContaining('belongs in docs/rules/durability.json'),
    );
  });

  it('fails on an id or alias used twice', () => {
    expect(withRule((r) => (r['id'] = 'sup.short-runs'))).toContainEqual(
      expect.stringContaining('"sup.short-runs" is already used'),
    );
    expect(withRule((r) => (r['aliases'] = ['dur.no-replicas']))).toContainEqual(
      expect.stringContaining('"dur.no-replicas" is already used in docs/rules/supervision.json'),
    );
    expect(withRule((r) => (r['aliases'] = ['zzz.old']))).toContainEqual(
      expect.stringContaining('alias "zzz.old" must be'),
    );
  });

  it("fails on related or supersededBy ids that don't exist", () => {
    expect(withRule((r) => (r['related'] = ['sup.nothing']))).toContainEqual(
      expect.stringContaining('related "sup.nothing" doesn\'t exist'),
    );
    const m = withRule((r) => {
      r['status'] = 'superseded';
      r['supersededBy'] = 'sup.nothing';
      delete r['since'];
    });
    expect(m).toContainEqual(expect.stringContaining('supersededBy "sup.nothing" doesn\'t exist'));
  });

  it('accepts an alias in related', () => {
    expect(
      withRule((r) => {
        r['aliases'] = ['sup.bus-limit'];
        r['related'] = ['sup.bus-limit'];
      }),
    ).toEqual([]);
  });

  it('fails on a missing code path', () => {
    const r = rules();
    expect(
      messages(input(registry(r), { exists: (p) => p !== 'packages/host/src/kernel.ts' })),
    ).toContainEqual(
      expect.stringContaining('code path "packages/host/src/kernel.ts" doesn\'t exist'),
    );
  });

  it('fails on events that are broken', () => {
    expect(ev((e) => (e['type'] = 'merged'))).toContainEqual(
      expect.stringContaining('"type" must be one of'),
    );
    expect(ev((e) => (e['date'] = '3 Nov'))).toContainEqual(
      expect.stringContaining('"date" must be YYYY-MM-DD'),
    );
    expect(ev((e) => (e['date'] = '2026-12-01'))).toContainEqual(
      expect.stringContaining('oldest first'),
    );
    expect(ev((e) => (e['why'] = ''))).toContainEqual(expect.stringContaining('"why" must be'));
    expect(ev((e) => (e['note'] = 'x'))).toContainEqual(
      expect.stringContaining('unknown field "note"'),
    );
    expect(ev((e) => (e['ref'] = 'ADR 0007 §1'))).toContainEqual(
      expect.stringContaining('must be adr/NNNN#heading-anchor'),
    );
    expect(ev((e) => (e['ref'] = '#12'))).toContainEqual(
      expect.stringContaining("a decided event's ref must be adr or source, not issue"),
    );
  });

  it('fails on a clarified or amended event with no prev', () => {
    const m = withRule((r) => delete evs(r)[1]!['prev']);
    expect(m).toContainEqual(expect.stringContaining('a clarified event needs "prev"'));
    const n = withRule((r) => (evs(r)[1]!['type'] = 'amended'));
    expect(n).toEqual([]);
  });

  it('fails on an ADR ref to a missing file or heading', () => {
    expect(withRule((r) => (evs(r)[0]!['ref'] = 'adr/0099#decision'))).toContainEqual(
      expect.stringContaining('no ADR 0099 in docs/adr'),
    );
    expect(withRule((r) => (evs(r)[0]!['ref'] = 'adr/0007'))).toContainEqual(
      expect.stringContaining('ref "adr/0007" must be adr/NNNN#heading-anchor'),
    );
    expect(withRule((r) => (evs(r)[0]!['ref'] = 'adr/0007#2-nothing'))).toContainEqual(
      expect.stringContaining('no heading #2-nothing in 0007-bus-worker-supervision.md'),
    );
  });

  it('fails on a bare number two ADR files share, and passes a ref that names the file (ADR 0003, amended 2026-12-04)', () => {
    const bare = messages(input(registry(), { adrs: twins() }));
    expect(bare).toContainEqual(
      expect.stringContaining(
        'ref "adr/0007#1-supervise-the-bus-like-an-isolate": ADR 0007 is ambiguous: 0007-bus-worker-supervision.md and 0007-other.md share the number; name the file, as adr/0007-bus-worker-supervision#1-supervise-the-bus-like-an-isolate',
      ),
    );
    const named = rules();
    for (const r of [...named.sup, ...named.dur])
      for (const e of r.events)
        e.ref = e.ref.replace('adr/0007#', 'adr/0007-bus-worker-supervision#');
    expect(messages(input(registry(named), { adrs: twins() }))).toEqual([]);
    expect(withRule((r) => (evs(r)[0]!['ref'] = 'adr/0007-nothing#decision'))).toContainEqual(
      expect.stringContaining(
        'ref "adr/0007-nothing#decision": no ADR file 0007-nothing in docs/adr',
      ),
    );
  });

  it('names the file that has the heading in the hint for a shared number (amended 2026-12-06)', () => {
    const files = (other: string) =>
      new Map([
        ['0007-aaa.md', parseAdr('0007-aaa.md', other)!],
        ['0007-bus-worker-supervision.md', parseAdr('0007-bus-worker-supervision.md', ADR_7)!],
      ]);
    const ref = 'ref "adr/0007#1-supervise-the-bus-like-an-isolate": ADR 0007 is ambiguous';
    const second = messages(input(registry(), { adrs: files('# Other\n\n## Decision\n') }));
    expect(second).toContainEqual(
      expect.stringContaining(
        `${ref}: 0007-aaa.md and 0007-bus-worker-supervision.md share the number; name the file, as adr/0007-bus-worker-supervision#1-supervise-the-bus-like-an-isolate`,
      ),
    );
    const both = messages(input(registry(), { adrs: files(ADR_7) }));
    expect(both).toContainEqual(
      expect.stringContaining(
        'as adr/0007-aaa#1-supervise-the-bus-like-an-isolate or adr/0007-bus-worker-supervision#1-supervise-the-bus-like-an-isolate',
      ),
    );
    const neither = withRule((r) => (evs(r)[0]!['ref'] = 'adr/0007#2-nothing'));
    expect(neither).toContainEqual(expect.stringContaining('no heading #2-nothing'));
    const none = messages(
      input(
        registry(
          (() => {
            const r = rules();
            r.sup[0]!.events[0]!.ref = 'adr/0007#2-nothing';
            return r;
          })(),
        ),
        { adrs: twins() },
      ),
    );
    expect(none).toContainEqual(
      expect.stringContaining(
        'ref "adr/0007#2-nothing": ADR 0007 is ambiguous: 0007-bus-worker-supervision.md and 0007-other.md share the number, and none has a heading #2-nothing',
      ),
    );
  });

  it('lets a withdrawn or removed event cite a PR (amended 2026-12-06)', () => {
    const withdraw = withRule((r) => {
      r['status'] = 'withdrawn';
      delete r['since'];
      pushEvent(r, { type: 'withdrawn', date: '2026-12-01', ref: '#90', why: 'Dropped.' });
    });
    expect(withdraw).toEqual([]);
    const removed = withRule((r) =>
      pushEvent(r, { type: 'removed', date: '2026-12-01', ref: 'isoloop/isoloop#9', why: 'Gone.' }),
    );
    expect(removed.filter((m) => m.includes("removed event's ref"))).toEqual([]);
    expect(
      withRule((r) =>
        pushEvent(r, { type: 'decided', date: '2026-12-01', ref: '#90', why: 'No.' }),
      ),
    ).toContainEqual(expect.stringContaining("a decided event's ref must be adr or source"));
  });

  it('takes "corrects" only on a corrected event, naming a type and a date (amended 2026-12-06)', () => {
    expect(corrected('decided 2026-11-20')).toEqual([]);
    expect(corrected('decided 2026-11-20', 'clarified')).toContainEqual(
      expect.stringContaining('only a corrected event has "corrects"'),
    );
    expect(corrected('decide 2026-11-20')).toContainEqual(
      expect.stringContaining('"corrects" must be the type and date of the event it replaces'),
    );
    expect(corrected('decided')).toHaveLength(1);
  });

  it('holds no ADR to Rules: lines by number when rulesLinesFrom is left out (ADR 0007, clarified 2026-12-06)', () => {
    const dated = parseAdr(
      '20250114-use-postgres.md',
      '# Use Postgres\n\n## Decision\n\nWe use Postgres.\n',
    )!;
    expect(dated.number).toBe('20250114');
    expect(dated.unruled).not.toEqual([]);
    const a = new Map([...adrs(), [dated.file, dated]]);
    const held = messages(input(registry(), { adrs: a }));
    expect(held).toContainEqual(expect.stringContaining('has no Rules: line'));
    useWorkspace({
      repoRoot: '/repo',
      home: '/repo/docs',
      config: parseConfig({ project: 'Test', github: { owner: 'acme', repo: 'repo' } }),
    });
    expect(messages(input(registry(), { adrs: a }))).toEqual([]);
  });

  it('finds an ADR from a ref with fewer zeros', () => {
    expect(
      withRule((r) => (evs(r)[0]!['ref'] = 'adr/7#1-supervise-the-bus-like-an-isolate')),
    ).toEqual([]);
    expect(withRule((r) => (evs(r)[0]!['ref'] = 'adr/8#decision'))).toContainEqual(
      expect.stringContaining('no ADR 8 in docs/adr'),
    );
  });

  it('fails on a Rules: line naming an unknown id', () => {
    const a = new Map([
      ['0007', parseAdr('0007-bus-worker-supervision.md', `${ADR_7}\nRules: \`sup.gone\`\n`)!],
    ]);
    expect(messages(input(registry(), { adrs: a }))).toContainEqual(
      expect.stringContaining(
        'docs/adr/0007-bus-worker-supervision.md: Rules: line names "sup.gone"',
      ),
    );
  });

  it("fails when the status doesn't match the fields and events", () => {
    expect(withRule((r) => delete r['since'])).toContainEqual(
      expect.stringContaining('an active rule needs "since"'),
    );
    expect(
      withRule((r) => {
        const list: unknown = r['events'];
        if (Array.isArray(list)) list.pop();
      }),
    ).toContainEqual(expect.stringContaining('an active rule needs a shipped event'));
    expect(withRule((r) => delete r['target'], 1)).toContainEqual(
      expect.stringContaining('a decided rule needs "target"'),
    );
    expect(withRule((r) => (r['target'] = '0.3.0'))).toContainEqual(
      expect.stringContaining('only a decided or proposed rule has "target"'),
    );
    expect(withRule((r) => (r['status'] = 'withdrawn'))).toContainEqual(
      expect.stringContaining('a withdrawn rule needs a withdrawn or removed event'),
    );
    const rejected = rules();
    raw(rejected.dur[0]!.events[0])['type'] = 'removed';
    expect(messages(input(registry(rejected)))).toContainEqual(
      expect.stringContaining('a rejected rule needs a rejected event'),
    );
    expect(withRule((r) => (r['status'] = 'superseded'))).toContainEqual(
      expect.stringContaining('a superseded rule needs "supersededBy"'),
    );
    expect(
      withRule((r) => {
        r['status'] = 'superseded';
        r['supersededBy'] = 'sup.short-runs';
      }),
    ).toContainEqual(expect.stringContaining('a superseded rule needs a superseded event'));
    expect(
      withRule((r) => {
        r['status'] = 'superseded';
        r['supersededBy'] = 'sup.short-runs';
        pushEvent(r, {
          type: 'superseded',
          date: '2026-11-25',
          ref: 'adr/0007#decision',
          why: 'Replaced.',
        });
      }),
    ).toEqual([]);
    expect(
      withRule((r) => {
        pushEvent(r, { type: 'superseded', date: '2026-11-25', ref: '#12', why: 'Replaced.' });
      }),
    ).toContainEqual(
      expect.stringContaining("a superseded event's ref must be adr or source, not issue"),
    );
    expect(withRule((r) => (r['supersededBy'] = 'sup.short-runs'))).toContainEqual(
      expect.stringContaining('only a superseded rule has "supersededBy"'),
    );
  });

  it('fails an ADR from 0026 on with a decision that has no Rules: line, not an older one', () => {
    const md =
      '# ADR\n\n## Decision\n\n1. **One.**\n\n   Rules: `sup.restart-limit`\n\n2. **Two.**\n';
    const a = new Map([
      ['0007', parseAdr('0007-bus-worker-supervision.md', ADR_7)!],
      ['0026', parseAdr('0026-rules.md', md)!],
      ['0001', parseAdr('0001-old.md', md)!],
    ]);
    expect(messages(input(registry(), { adrs: a }))).toEqual([
      'docs/adr/0026-rules.md: decision 2 has no Rules: line',
    ]);
  });

  it("fails when a heading unit's Rules: line and the refs to it disagree, unless the line bears on", () => {
    const md = [
      '# ADR 0042',
      '',
      '## Decision',
      '',
      '### 1. One',
      '',
      'Rules: `sup.restart-limit`, `sup.short-runs`',
      '',
      '### 2. Two',
      '',
      'Rules: (bears on) `sup.short-runs`',
      '',
      '1. **An item, not checked.**',
      '',
      '   Rules: `sup.short-runs`',
    ].join('\n');
    const r = rules();
    for (const ref of ['adr/0042#1-one', 'adr/0042#2-two'])
      pushEvent(raw(r.sup[0]), {
        type: 'clarified',
        date: '2026-11-30',
        ref,
        why: 'Reworded.',
        prev: 'Before.',
      });
    const a = new Map([
      ['0007', parseAdr('0007-bus-worker-supervision.md', ADR_7)!],
      ['0042', parseAdr('0042-x.md', md)!],
    ]);
    const reg = registry(r);
    expect(messages(input(reg, { adrs: a, readme: safeReadme(reg, a) }))).toEqual([
      'docs/adr/0042-x.md: decision 1: its Rules: line names "sup.short-runs", but no event of it cites #1-one',
      'docs/adr/0042-x.md: decision 2: "sup.restart-limit" has an event citing #2-two, but isn\'t on its Rules: line',
    ]);
  });

  it('holds a repo rule to a built event and no versions', () => {
    expect(repo(() => {})).toEqual([]);
    expect(repo((r) => (r['repo'] = 'yes'))).toContainEqual(
      expect.stringContaining('"repo" must be true or false'),
    );
    expect(repo((r) => (r['since'] = '0.1.0'))).toContainEqual(
      expect.stringContaining('a repo rule has no "since"'),
    );
    expect(repo((r) => (r['target'] = '0.2.0'))).toContainEqual(
      expect.stringContaining('a repo rule has no "target"'),
    );
    expect(
      repo((r) => pushEvent(r, { type: 'shipped', date: '2026-11-30', ref: 'v0.2.0', why: 'x' })),
    ).toContainEqual(expect.stringContaining('a repo rule has no shipped event'));
    expect(
      repo((r) => {
        const list: unknown = r['events'];
        if (Array.isArray(list)) list.pop();
      }),
    ).toContainEqual(expect.stringContaining('an active repo rule needs a built event'));
    expect(
      repo((r) => {
        r['status'] = 'decided';
        const list: unknown = r['events'];
        if (Array.isArray(list)) list.pop();
      }),
    ).toEqual([]);
  });

  it('fails a version PR that leaves a rule waiting on its version', () => {
    expect(messages(input(registry(), { version: '0.2.0' }))).toContainEqual(
      expect.stringContaining(
        'sup.short-runs: target 0.2.0 is reached (packages are at 0.2.0): run archeion ship 0.2.0',
      ),
    );
    expect(messages(input(registry(), { version: '0.2.0-next.9' }))).toEqual([]);
  });

  it('fails when the README is out of date', () => {
    expect(messages(input(registry(), { readme: '# Rules\n' }))).toEqual([
      'docs/rules/README.md: out of date: run archeion build',
    ]);
    expect(messages(input(registry(), { readme: undefined }))).toHaveLength(1);
  });
});

describe('closed statuses (ADR 0003, amended 2026-12-07)', () => {
  const removed = { type: 'removed', date: '2026-12-01', ref: '#40', why: 'Taken out.' };
  const reopened = { type: 'reopened', date: '2026-12-02', ref: '#41', why: 'Back in.' };
  const close = (r: Raw, status?: string): void => {
    pushEvent(r, removed);
    if (status) r['status'] = status;
  };

  it('accepts a removed event for a withdrawn rule', () => {
    expect(withRule((r) => close(r, 'withdrawn'))).toEqual([]);
  });

  it('fails a rule whose last status-setting event closes it while its status is open', () => {
    expect(withRule((r) => close(r))).toContainEqual(
      expect.stringContaining(
        'sup.restart-limit: its last status-setting event, removed 2026-12-01, says the rule no longer holds, but its status is "active": set "status" to "withdrawn"',
      ),
    );
  });

  it("doesn't let a clarified event after a close reopen the rule", () => {
    expect(
      withRule((r) => {
        close(r);
        pushEvent(r, {
          type: 'clarified',
          date: '2026-12-02',
          ref: 'adr/0007#1-supervise-the-bus-like-an-isolate',
          why: 'Wording.',
          prev: 'Old wording.',
        });
      }),
    ).toContainEqual(expect.stringContaining('says the rule no longer holds'));
  });

  it('lets a reopened event after a close make an open status valid', () => {
    expect(
      withRule((r) => {
        close(r);
        pushEvent(r, reopened);
      }),
    ).toEqual([]);
  });

  it('asks for superseded and supersededBy after a superseded event', () => {
    expect(
      withRule((r) =>
        pushEvent(r, {
          type: 'superseded',
          date: '2026-12-01',
          ref: 'adr/0007#1-supervise-the-bus-like-an-isolate',
          why: 'Replaced.',
        }),
      ),
    ).toContainEqual(expect.stringContaining('set "status" to "superseded" with "supersededBy"'));
  });

  it('fails a second closing event with no reopened event between', () => {
    expect(
      withRule((r) => {
        close(r, 'withdrawn');
        pushEvent(r, { ...removed, date: '2026-12-03' });
      }),
    ).toContainEqual(
      expect.stringContaining(
        'the removed 2026-12-03 event closes a rule the removed 2026-12-01 event already closed',
      ),
    );
    expect(
      withRule((r) => {
        close(r, 'withdrawn');
        pushEvent(r, reopened);
        pushEvent(r, { ...removed, date: '2026-12-03' });
      }),
    ).toEqual([]);
  });
});

describe('rules:build', () => {
  it('shows a repo rule as in force since its PR', () => {
    const r = rules();
    const rule = raw(r.sup[1]);
    rule['repo'] = true;
    rule['status'] = 'active';
    delete rule['target'];
    const md = renderReadme(registry(r), adrs());
    expect(md).toContain(
      '| active, repo | in force since [#430](https://github.com/acme/repo/issues/430) |',
    );
  });

  it('labels a withdrawn rule removed after it shipped, in the README and the data (ADR 0011, decision 6)', () => {
    const r = rules();
    const { since: _since, ...rest } = r.sup[0]!;
    r.sup[0] = {
      ...rest,
      status: 'withdrawn',
      events: [
        ...rest.events,
        { type: 'removed', date: '2026-11-30', ref: '#431', why: 'Taken out.' },
      ],
    };
    const md = renderReadme(registry(r), adrs());
    expect(md).toContain('| withdrawn, removed |');
    // `removed` is the last key of the labelled rule, after its concept.
    const json = JSON.stringify(boardData(registry(r), adrs()));
    expect(json.match(/"removed":true/g)).toHaveLength(1);
    expect(json.indexOf('"removed":true')).toBeGreaterThan(
      json.indexOf('"id":"sup.restart-limit"'),
    );
    expect(json.indexOf('"removed":true')).toBeLessThan(json.indexOf('"id":"sup.short-runs"'));
  });

  it("writes a section per concept, a table and each rule's history", () => {
    const md = renderReadme(registry(), adrs());
    expect(md).toContain('## Supervision');
    expect(md).toContain(
      '| `sup.restart-limit` | The bus worker restarts at most `maxRestarts` times in `withinMs`. | `3 restarts`, `60 000 ms` | active | since `0.1.0` |',
    );
    expect(md).toContain(
      '| `sup.short-runs` | A crash after a short healthy run counts. |  | decided | target `0.2.0` |',
    );
    expect(md).toContain('- **Why:** A default, not a fixed limit.');
    expect(md).toContain(
      '- 2026-11-20 · clarified · [ADR 0007 · Amended: the restart limit is a default (2026-11-20)](../adr/0007-bus-worker-supervision.md#amended-the-restart-limit-is-a-default-2026-11-20) · A default, not a fixed limit. Before: Read as a fixed 3 in 60 s.',
    );
    expect(md).toContain('[#430](https://github.com/acme/repo/issues/430)');
    expect(md).toContain('[v0.1.0](https://github.com/acme/repo/releases/tag/v0.1.0)');
  });

  it('inlines the data into the board, escaping `</`', () => {
    const r = rules();
    r.sup[0]!.statement = 'A </script> in a statement.';
    const html = renderBoard(
      {
        shell: '<title>/*TITLE*/</title><style>/*STYLES*/</style><script>/*SCRIPTS*/</script>',
        css: [],
        js: ['const D = /*RULES_DATA*/null;'],
      },
      boardData(registry(r), adrs()),
    );
    expect(html).not.toContain('</script> in');
    expect(html).toContain('\\u003c/script> in');
    const data: unknown = JSON.parse(
      html.slice(html.indexOf('= ') + 2, html.indexOf(';\nRules.start();')),
    );
    expect(data).toMatchObject({
      refs: {
        'adr/0007#1-supervise-the-bus-like-an-isolate': {
          label: 'ADR 0007 · 1. Supervise the bus like an isolate',
          url: 'https://github.com/acme/repo/blob/main/docs/adr/0007-bus-worker-supervision.md#1-supervise-the-bus-like-an-isolate',
        },
      },
    });
  });

  it('refuses sources with a placeholder missing', () => {
    expect(() => renderBoard({ shell: '<p>no data</p>', css: [], js: ['x'] }, {})).toThrow(
      /placeholder/,
    );
    expect(() =>
      renderBoard({ shell: '<p>no marks</p>', css: [], js: ['/*RULES_DATA*/null'] }, {}),
    ).toThrow(/placeholder/);
  });

  it('builds the real page: the shell, then every view, then start()', () => {
    const src = readBoardSources();
    const html = renderBoard(src, boardData(registry(), adrs()), 'A & B');
    expect(html).toContain('<title>A &amp; B</title>');
    expect(html).not.toMatch(/\/\*(TITLE|STYLES|SCRIPTS|RULES_DATA)\*\//);
    for (const id of ['board', 'agenda']) expect(html).toContain(`id: '${id}'`);
    expect(html.indexOf('const Rules =')).toBeLessThan(html.indexOf("id: 'board'"));
    expect(html.trimEnd()).toMatch(/Rules\.start\(\);\s*<\/script>\s*<\/body>\s*<\/html>$/);
  });

  it('adds the derived model and the keywords to the page data', () => {
    const r = rules();
    const data = boardData(
      {
        ...registry(r),
        keywords: [
          { id: 'crash-loop', label: 'Crash loop', definition: 'Keeps crashing.', aliases: [] },
        ],
      },
      adrs(),
    );
    expect(data).toMatchObject({
      keywords: [{ id: 'crash-loop' }],
      model: { keywordRules: { 'crash-loop': [] } },
    });
  });
});

const dated = (date: string, type: Rule['events'][number]['type']) => ({
  type,
  date,
  ref: '#1',
  why: 'x',
});

describe('rules:ship', () => {
  it('turns a target into since, adds a shipped event, and passes the check after', () => {
    const reg = registry();
    expect(messages(input(reg, { version: '0.2.0' }))).not.toEqual([]);
    const shipped = ship(reg, '0.2.0', '2026-12-10');
    expect([...shipped]).toEqual([['docs/rules/supervision.json', ['sup.short-runs']]]);
    const r = rulesIn(reg.files[0]!.data)[1]!;
    expect(r.status).toBe('active');
    expect(r.since).toBe('0.2.0');
    expect('target' in r).toBe(false);
    expect(Object.keys(r)).toEqual(['id', 'statement', 'status', 'since', 'events']);
    expect(r.events.at(-1)).toEqual({
      type: 'shipped',
      date: '2026-12-10',
      ref: 'v0.2.0',
      why: 'First released in 0.2.0.',
    });
    expect(messages(input(reg, { version: '0.2.0' }))).toEqual([]);
  });

  it('puts a backdated shipped event in date order, so the check still passes', () => {
    const reg = registry();
    ship(reg, '0.2.0', '2026-11-20');
    const r = rulesIn(reg.files[0]!.data)[1]!;
    expect(r.events.map((e) => `${e.date} ${e.type}`)).toEqual([
      '2026-11-20 shipped',
      '2026-11-24 decided',
      '2026-11-24 built',
    ]);
    expect(messages(input(reg, { version: '0.2.0' }))).toEqual([]);
  });

  it('inserts an event after every event dated on or before it', () => {
    const events = [dated('2026-01-01', 'decided'), dated('2026-02-01', 'built')];
    expect(inDateOrder(events, dated('2026-02-01', 'shipped')).map((e) => e.type)).toEqual([
      'decided',
      'built',
      'shipped',
    ]);
    expect(inDateOrder(events, dated('2026-01-15', 'shipped')).map((e) => e.type)).toEqual([
      'decided',
      'shipped',
      'built',
    ]);
    expect(inDateOrder(events, dated('2026-03-01', 'shipped')).at(-1)!.type).toBe('shipped');
  });

  it('skips repo rules', () => {
    const r = rules();
    raw(r.sup[1])['repo'] = true;
    const reg = registry(r);
    expect(ship(reg, '0.2.0', '2026-12-10').size).toBe(0);
  });

  it('leaves rules with another target alone', () => {
    const reg = registry();
    expect(ship(reg, '0.3.0', '2026-12-10').size).toBe(0);
    expect(rulesIn(reg.files[0]!.data)[1]!.status).toBe('decided');
  });
});

const rule = (id: string, over: Partial<Rule> = {}): Rule => ({
  id,
  statement: 'A rule.',
  status: 'active',
  events: [{ type: 'decided', date: '2026-11-03', ref: 'adr/0007#one', why: 'Because.' }],
  ...over,
});

const closeEvent = (type: 'removed' | 'withdrawn', date = '2026-11-20') =>
  ({ type, date, ref: '#2', why: 'Taken out.' }) as const;

describe('the removed label (ADR 0011, decision 6)', () => {
  const shipped = { type: 'shipped', date: '2026-11-10', ref: 'v0.1.0', why: 'Released.' } as const;
  const built = { type: 'built', date: '2026-11-05', ref: '#1', why: 'Merged.' } as const;
  const base = rule('a.x').events;

  it('holds for a withdrawn rule closed after it shipped, by removed or withdrawn', () => {
    expect(
      isRemoved(
        rule('a.x', { status: 'withdrawn', events: [...base, shipped, closeEvent('removed')] }),
      ),
    ).toBe(true);
    expect(
      isRemoved(
        rule('a.x', { status: 'withdrawn', events: [...base, shipped, closeEvent('withdrawn')] }),
      ),
    ).toBe(true);
  });

  it('holds for a repo rule closed after its built event', () => {
    expect(
      isRemoved(
        rule('a.x', {
          status: 'withdrawn',
          repo: true,
          events: [...base, built, closeEvent('removed')],
        }),
      ),
    ).toBe(true);
  });

  it("doesn't hold for a rule that never shipped, or isn't withdrawn", () => {
    expect(
      isRemoved(
        rule('a.x', { status: 'withdrawn', events: [...base, built, closeEvent('removed')] }),
      ),
    ).toBe(false);
    expect(
      isRemoved(
        rule('a.x', {
          status: 'withdrawn',
          events: [...base, closeEvent('withdrawn', '2026-11-04'), shipped],
        }),
      ),
    ).toBe(false);
    expect(isRemoved(rule('a.x', { status: 'active', events: [...base, shipped] }))).toBe(false);
  });
});

describe('the derived model', () => {
  it('takes symbols from backticks in the statement and knob, and the errors', () => {
    const r = rule('sup.a', {
      statement: 'Restarts at most `maxRestarts` times, then `isolate failed` and `main`.',
      knob: '`KernelConfig.supervisor`',
      errors: ['bus_unavailable'],
    });
    expect(symbolsOf(r, new Set(['main']))).toEqual([
      'maxRestarts',
      'KernelConfig.supervisor',
      'bus_unavailable',
    ]);
  });

  it('reads the ADR sections a rule cites, anchors only', () => {
    const r = rule('sup.a', {
      events: [
        { type: 'decided', date: '2026-11-03', ref: 'adr/0007#one', why: 'x' },
        { type: 'built', date: '2026-11-04', ref: '#12', why: 'x' },
        { type: 'amended', date: '2026-11-05', ref: 'adr/0007#one', why: 'x', prev: 'y' },
        { type: 'clarified', date: '2026-11-06', ref: 'adr/7#one', why: 'x', prev: 'y' },
      ],
    });
    expect(sectionsOf(r)).toEqual(['adr/0007#one']);
  });

  it('meets refs to one ADR however they write its number, in number order', () => {
    const flows = sourceFlows([
      cite('sup.a', 'adr/10#x'),
      cite('sup.b', 'adr/7#x'),
      cite('sup.c', 'adr/0007#y'),
    ]);
    expect(flows.map((f) => [f.adr, f.rules])).toEqual([
      ['0007', ['sup.b', 'sup.c']],
      ['0010', ['sup.a']],
    ]);
  });

  it('links written pairs once with weight 1, through aliases', () => {
    const a = rule('sup.a', { related: ['sup.old-b'] });
    const b = rule('sup.b', { aliases: ['sup.old-b'], related: ['sup.a'] });
    const { links } = deriveLinks([a, b], { cap: 12, symbols: {} });
    const related = links.filter((l) => l.kind === 'related');
    expect(related).toEqual([{ a: 'sup.a', b: 'sup.b', kind: 'related', weight: 1, keys: [] }]);
  });

  it('weighs a shared key 1/(n−1) and lists a key past the cap', () => {
    const three = ['sup.a', 'sup.b', 'sup.c'].map((id) => rule(id, { code: ['x.ts'] }));
    const { links } = deriveLinks(three, { cap: 12, symbols: {} });
    const code = links.filter((l) => l.kind === 'code');
    expect(code).toHaveLength(3);
    for (const l of code) expect(l.weight).toBeCloseTo(0.5);
    const many = Array.from({ length: 4 }, (_, i) => rule(`sup.r${i}`, { code: ['k.ts'] }));
    const capped = deriveLinks(many, { cap: 3, symbols: {} });
    expect(capped.links.filter((l) => l.kind === 'code')).toEqual([]);
    expect(capped.tooCommon.filter((k) => k.kind === 'code')).toEqual([
      { kind: 'code', key: 'k.ts', rules: 4, ids: ['sup.r0', 'sup.r1', 'sup.r2', 'sup.r3'] },
    ]);
  });

  it('adds up the weights of several shared keys of one kind', () => {
    const a = rule('sup.a', { code: ['x.ts', 'y.ts'] });
    const b = rule('sup.b', { code: ['x.ts', 'y.ts'] });
    const { links } = deriveLinks([a, b], { cap: 12, symbols: {} });
    expect(links.find((l) => l.kind === 'code')).toMatchObject({
      weight: 2,
      keys: ['x.ts', 'y.ts'],
    });
    const sec = links.find((l) => l.kind === 'section');
    expect(sec).toMatchObject({ keys: ['adr/0007#one'], weight: 1 });
  });

  it("lists each keyword's rules, with no rules for an unused keyword", () => {
    const vocab = [
      { id: 'crash-loop', label: 'Crash loop', definition: 'x', aliases: [] },
      { id: 'tabs', label: 'Tabs', definition: 'x', aliases: [] },
    ];
    const rs = [
      rule('sup.a', { keywords: ['crash-loop'] }),
      rule('sup.b', { keywords: ['crash-loop'] }),
    ];
    expect(keywordRules(rs, vocab)).toEqual({ 'crash-loop': ['sup.a', 'sup.b'], tabs: [] });
    expect(
      buildModel(rs, vocab, { cap: 12, symbolsIgnore: [] }).keywordRules['crash-loop'],
    ).toEqual(['sup.a', 'sup.b']);
  });

  it("ties keywords by shared rules, weighted by √(n_a × n_b), keeping each one's strongest", () => {
    const edges = keywordEdges({ a: ['r1', 'r2'], b: ['r1', 'r2', 'r3', 'r4'], c: ['r9'], d: [] });
    expect(edges).toEqual([{ a: 'a', b: 'b', shared: 2, weight: 2 / Math.sqrt(8) }]);
    const many = Object.fromEntries(
      ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'].map((k) => [k, ['shared', k]]),
    );
    const capped = keywordEdges(many, 2);
    for (const k of Object.keys(many))
      expect(capped.filter((e) => e.a === k || e.b === k).length).toBeGreaterThanOrEqual(1);
    expect(capped.length).toBeLessThan(15);
  });

  it('places keywords the same way every time, inside the plane, skipping unused ones', () => {
    const counts = { a: 5, b: 2, c: 1, unused: 0 };
    const edges = keywordEdges({ a: ['r1', 'r2'], b: ['r1', 'r2'], c: ['r3'] });
    const labels = { a: 'A', b: 'B', c: 'C' };
    const one = layoutKeywords(counts, edges, labels);
    expect(one).toEqual(layoutKeywords(counts, edges, labels));
    expect(one.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    for (const n of one) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x).toBeLessThanOrEqual(1000);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeLessThanOrEqual(600);
    }
    expect(one.find((n) => n.id === 'a')!.r).toBeGreaterThan(one.find((n) => n.id === 'c')!.r);
    expect(layoutKeywords({}, [], {})).toEqual([]);
    expect(keywordGraph({}, []).nodes).toEqual([]);
  });

  it('finds rules in other concepts sharing keywords, rare keywords first', () => {
    const rs = [
      rule('sup.a', { keywords: ['rare', 'common'] }),
      rule('sup.b', { keywords: ['rare', 'common'] }),
      rule('bus.c', { keywords: ['common'] }),
      rule('dur.d', { keywords: ['rare'] }),
      rule('bus.e', { keywords: ['common'] }),
      rule('bus.f', { keywords: ['common'] }),
      rule('iso.g'),
    ];
    const by = keywordRules(rs, [
      { id: 'rare', label: 'Rare', definition: 'x', aliases: [] },
      { id: 'common', label: 'Common', definition: 'x', aliases: [] },
    ]);
    const near = keywordNeighbours(rs, by, 2);
    expect(near['sup.a']!.map((n) => n.id)).toEqual(['dur.d', 'bus.c']);
    expect(near['sup.a']![0]).toMatchObject({ keywords: ['rare'] });
    expect(near['sup.a']!.some((n) => n.id === 'sup.b')).toBe(false);
    expect(near['iso.g']).toBeUndefined();
  });
});

/** A rule whose one event, decided, cites `ref`. */
function cite(id: string, ref: string) {
  return {
    concept: 'sup',
    rule: rule(id, { events: [{ type: 'decided', date: '2026-11-03', ref, why: 'x' }] }),
  };
}

const at = (concept: string, r: Rule) => ({ concept, rule: r });

describe('the Sources model', () => {
  it("flows each rule from its first ADR event's ADR into its concept, split by that event's type", () => {
    const flows = sourceFlows([
      at('sup', rule('sup.a')),
      at('sup', rule('sup.b')),
      at('dur', rule('dur.a')),
      at(
        'sup',
        rule('sup.c', {
          status: 'rejected',
          events: [{ type: 'rejected', date: '2026-11-03', ref: 'adr/0007#alt', why: 'x' }],
        }),
      ),
      at(
        'ver',
        rule('ver.a', {
          repo: true,
          events: [{ type: 'built', date: '2026-11-03', ref: '#9', why: 'x' }],
        }),
      ),
    ]);
    expect(flows.map((f) => [f.adr, f.concept, f.type, f.rules])).toEqual([
      ['', 'ver', 'none', ['ver.a']],
      ['0007', 'sup', 'decided', ['sup.a', 'sup.b']],
      ['0007', 'dur', 'decided', ['dur.a']],
      ['0007', 'sup', 'rejected', ['sup.c']],
    ]);
    expect(sourceOf(rule('x.a', { events: [] }))).toBeNull();
  });

  it('lists every cited path once per rule, most cited first', () => {
    const paths = codePaths([
      rule('sup.a', { code: ['a.ts', 'b/'] }),
      rule('sup.b', { code: ['a.ts', 'a.ts'] }),
    ]);
    expect(paths).toEqual([
      { path: 'a.ts', rules: ['sup.a', 'sup.b'] },
      { path: 'b/', rules: ['sup.a'] },
    ]);
  });

  it('finds where the registry is weak, from the registry and the ADR files alone', () => {
    const rs = [
      at('sup', rule('sup.a', { code: ['a.ts'], keywords: ['k'] })),
      at('sup', rule('sup.b')),
      at('dur', rule('dur.a', { status: 'decided', target: '0.2.0' })),
      at(
        'dur',
        rule('dur.b', {
          status: 'rejected',
          events: [{ type: 'rejected', date: '2026-11-03', ref: 'adr/0007#one', why: 'x' }],
        }),
      ),
      at(
        'ver',
        rule('ver.a', {
          repo: true,
          events: [{ type: 'built', date: '2026-11-03', ref: '#9', why: 'x' }],
        }),
      ),
    ];
    const tooCommon = [{ kind: 'section' as const, key: 'adr/0007#one', rules: 20, ids: [] }];
    const links = [{ a: 'sup.a', b: 'dur.a', kind: 'related' as const, weight: 1, keys: [] }];
    const adrFiles = [
      { file: '0007-bus.md', hasRules: true },
      { file: '0012-built-apart.md', hasRules: false },
    ];
    const by = Object.fromEntries(
      healthChecks(rs, adrFiles, tooCommon, links).map((h) => [h.id, h]),
    );
    expect(by['no-code']?.rules).toEqual(['sup.b', 'dur.a', 'ver.a']);
    expect(by['no-built']?.rules).toEqual(['sup.a', 'sup.b']);
    expect(by['coarse-anchor']?.rules).toEqual(['sup.a', 'sup.b', 'dur.a']);
    expect(by['no-keywords']?.rules).toEqual(['sup.b', 'dur.a', 'ver.a']);
    expect(by['adr-no-rules']?.items).toEqual(['0012-built-apart.md']);
    expect(by['concept-unlinked']?.items).toEqual(['ver']);
  });

  it('builds all three for the page', () => {
    const rs = [at('sup', rule('sup.a', { code: ['a.ts'] }))];
    const s = buildSources(rs, [], { links: [], tooCommon: [] });
    expect(s.flows).toHaveLength(1);
    expect(s.code).toEqual([{ path: 'a.ts', rules: ['sup.a'] }]);
    expect(s.health.map((h) => h.id)).toEqual([
      'no-code',
      'no-built',
      'coarse-anchor',
      'no-keywords',
      'adr-no-rules',
      'concept-unlinked',
    ]);
  });
});

describe('as of (amended 2026-11-28)', () => {
  const shipped = rule('sup.a', {
    status: 'active',
    since: '0.1.0',
    statement: 'Restarts 3 times, then fails.',
    events: [
      { type: 'decided', date: '2026-11-03', ref: 'adr/0007#one', why: 'x' },
      { type: 'built', date: '2026-11-05', ref: '#12', why: 'x' },
      { type: 'shipped', date: '2026-11-23', ref: 'v0.1.0', why: 'x' },
      {
        type: 'amended',
        date: '2026-11-24',
        ref: 'adr/0007#one',
        why: 'x',
        prev: 'Restarts 3 times in 60 s.',
      },
    ],
  });

  it('rebuilds status, since and wording per day, from the events and `prev`', () => {
    expect(historyOf(shipped)).toEqual([
      { date: '2026-11-03', status: 'decided', statement: 'Restarts 3 times in 60 s.' },
      {
        date: '2026-11-23',
        status: 'active',
        statement: 'Restarts 3 times in 60 s.',
        since: '0.1.0',
      },
      {
        date: '2026-11-24',
        status: 'active',
        statement: 'Restarts 3 times, then fails.',
        since: '0.1.0',
      },
    ]);
  });

  it('makes a repo rule active on its built event, and takes one snapshot per day', () => {
    const repoRule = rule('tool.a', {
      repo: true,
      status: 'active',
      events: [
        { type: 'decided', date: '2026-11-27', ref: 'adr/0026#one', why: 'x' },
        { type: 'built', date: '2026-11-27', ref: '#483', why: 'x' },
      ],
    });
    expect(historyOf(repoRule).map((s) => [s.date, s.status])).toEqual([['2026-11-27', 'active']]);
  });

  it('ends on the rule as stored', () => {
    const r = rule('sup.b', {
      status: 'withdrawn',
      events: [
        { type: 'decided', date: '2026-11-20', ref: 'adr/0001#w', why: 'x' },
        { type: 'corrected', date: '2026-11-22', ref: 'adr/0001#w', why: 'x' },
        { type: 'withdrawn', date: '2026-11-22', ref: 'adr/0001#w', why: 'x' },
      ],
    });
    const h = historyOf(r);
    expect(h[h.length - 1]).toMatchObject({ status: 'withdrawn', statement: r.statement });
  });

  it('names each day with events, the release shipped that day, and today', () => {
    const other = rule('sup.c', {
      events: [{ type: 'decided', date: '2026-11-28', ref: 'adr/0007#one', why: 'x' }],
    });
    expect(pointsOf([shipped, other])).toEqual([
      { id: '2026-11-03', date: '2026-11-03' },
      { id: '2026-11-05', date: '2026-11-05' },
      { id: 'v0.1.0', date: '2026-11-23', tag: 'v0.1.0' },
      { id: '2026-11-24', date: '2026-11-24' },
      { id: 'today', date: '2026-11-28' },
    ]);
  });

  it('keeps every rule in the demo registry consistent with its own history', () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-demo-'));
    cpSync(join(import.meta.dirname, '../fixtures/demo'), root, { recursive: true });
    useWorkspace({ repoRoot: root, home: join(root, '.archeion'), config: parseConfig({}) });
    const reg = readRegistry(root);
    for (const { rule: r } of rulesOf(reg)) {
      const h = historyOf(r);
      expect(h.length, r.id).toBeGreaterThan(0);
      for (let i = 1; i < h.length; i++)
        expect(h[i]!.date > h[i - 1]!.date, `${r.id}: dates ascend`).toBe(true);
    }
  });
});

const vocab = [
  {
    id: 'crash-loop',
    label: 'Crash loop',
    definition: 'Keeps crashing.',
    aliases: ['restart limit'],
  },
];
const run = (keywords: unknown, change: (r: Raw) => void = () => {}): string[] => {
  const r = rules();
  change(raw(r.sup[0]));
  const reg = { ...registry(r), keywords };
  return messages(input(reg));
};

describe('keywords in rules:check', () => {
  it('passes a rule naming a known keyword', () => {
    expect(run(vocab, (r) => (r['keywords'] = ['crash-loop']))).toEqual([]);
  });

  it('fails on an unknown keyword', () => {
    expect(run(vocab, (r) => (r['keywords'] = ['nope']))).toContain(
      'docs/rules/supervision.json: sup.restart-limit: keyword "nope" isn\'t in docs/rules/keywords.json',
    );
  });

  it('fails on a malformed vocabulary', () => {
    const out = run([
      { id: 'Bad Id', label: '', aliases: 'x', extra: 1 },
      { id: 'tabs', label: 'Tabs', definition: 'x', aliases: [] },
      { id: 'tabs', label: 'Tabs', definition: 'x', aliases: [] },
    ]);
    expect(out).toEqual(
      expect.arrayContaining([
        'docs/rules/keywords.json: keyword 1: unknown field "extra"',
        'docs/rules/keywords.json: keyword 1: "label" must be a non-empty string',
        'docs/rules/keywords.json: keyword 1: "definition" must be a non-empty string',
        'docs/rules/keywords.json: keyword 1: "aliases" must be an array of strings',
        'docs/rules/keywords.json: keyword 1: id must be kebab-case',
        'docs/rules/keywords.json: keyword id "tabs" is used twice',
      ]),
    );
    expect(run({ parseError: 'bad' })).toContain('docs/rules/keywords.json: not valid JSON: bad');
    expect(run({})).toContain('docs/rules/keywords.json: must be an array of keywords');
  });

  it('fails on a rule whose keywords field is not a list of strings', () => {
    expect(run(vocab, (r) => (r['keywords'] = 'crash-loop'))).toContain(
      'docs/rules/supervision.json: sup.restart-limit: "keywords" must be an array of strings',
    );
  });
});

describe('the config', () => {
  it('merges over the defaults', () => {
    const c = parseConfig({ project: 'X', github: { owner: 'o' }, links: { cap: 20 } });
    expect(pageName(c)).toBe('X Archeion');
    expect(pageName(parseConfig({}))).toBe('Archeion');
    expect(c.github).toEqual({ owner: 'o', repo: '' });
    expect(c.links.cap).toBe(20);
    expect(c.adrDir).toBe('docs/adr');
  });

  it('reads formatVersion: missing or 0 is format 0, 1 is this one, newer stops, anything else a type error', () => {
    expect(parseConfig({ project: 'X' }).formatVersion).toBe(0);
    expect(parseConfig({ formatVersion: 0, project: 'X' }).formatVersion).toBe(0);
    expect(parseConfig({ formatVersion: 1 }).formatVersion).toBe(1);
    expect(() => parseConfig({ formatVersion: 2, schemaOnlyIn05: true })).toThrow(
      'archeion.json: this registry uses format version 2, newer than this Archeion reads (1); upgrade @sabbz/archeion',
    );
    for (const bad of ['1', 1.5, -1, null])
      expect(() => parseConfig({ formatVersion: bad })).toThrow(
        'archeion.json: "formatVersion" must be a whole number',
      );
  });

  it('notes a registry in the previous format, starting with the fixed text the skill looks for', () => {
    const [note, ...more] = formatNotes({ formatVersion: 0 });
    expect(more).toEqual([]);
    expect(note!.startsWith('format 0: run archeion migrate')).toBe(true);
    expect(formatNotes({ formatVersion: 1 })).toEqual([]);
  });

  it('keeps a problem from a newer-format check as a notice on an older-format registry', () => {
    const r = rules();
    // A rule with no statement, which only the fake format 1 check below reports.
    const reg = registry({ ...r, sup: [...r.sup, { ...r.sup[0]!, id: 'sup.x', statement: '' }] });
    const ids = {
      ...CHECK_IDS,
      'rule.shape': { class: 'format', since: 1, what: 'fake' },
    } as const;
    const atZero = checkRegistry({ ...input(reg), formatVersion: 0, ids });
    expect(atZero.problems.map((p) => p.id)).not.toContain('rule.shape');
    expect(atZero.notices.some((n) => n.includes('[rule.shape]: a format 1 check'))).toBe(true);
    const atOne = checkRegistry({ ...input(reg), formatVersion: 1, ids });
    expect(atOne.problems.map((p) => p.id)).toContain('rule.shape');
    expect(atOne.notices).toEqual([]);
  });

  it('refuses unknown fields and wrong types', () => {
    expect(() => parseConfig({ nope: 1 })).toThrow(/unknown field "nope"/);
    expect(() => parseConfig({ project: 3 })).toThrow(/"project" must be a string/);
    expect(() => parseConfig({ title: 'X rules' })).toThrow(
      /"title" was replaced by "project" \(the project's name\); the page is called '<project> Archeion'/,
    );
    expect(() => parseConfig({ github: { owner: 1 } })).toThrow(/"github.owner" must be a string/);
    expect(() => parseConfig({ github: { x: 'y' } })).toThrow(/unknown field "github.x"/);
    expect(() => parseConfig({ symbolsIgnore: [1] })).toThrow(/array of strings/);
    expect(() => parseConfig([])).toThrow(/must be an object/);
  });

  it('reads ### headings that hold items as the units, and an alternatives heading as none', () => {
    const md = [
      '## Decision',
      '### Two parts',
      '1. **A CLI.** Text.',
      '2. **A skill.** Text.',
      '### Alternatives considered for the skill',
      '1. **A plugin.** Not taken.',
    ].join('\n\n');
    expect(readAdr(md).units.map((u) => u.name)).toEqual(['section "Two parts"']);
    const custom = md.replace('Alternatives considered', 'Roads not taken');
    expect(readAdr(custom).units.map((u) => u.name)).toHaveLength(2);
    const names = parseConfig({ adr: { alternatives: ['Roads not taken'] } }).adr;
    expect(readAdr(custom, names).units.map((u) => u.name)).toEqual(['section "Two parts"']);
  });

  it("adds section names from the adr key to the reader's defaults", () => {
    const c = parseConfig({ adr: { decision: ['Proposal'], notUnits: ['Risks'] } });
    expect(c.adr).toEqual({
      files: [],
      decision: ['Proposal'],
      alternatives: [],
      notUnits: ['Risks'],
    });
    const md = '## Proposal\n\n### Shape\n\nText.\n\n### Risks\n\nMore.\n';
    expect(readAdr(md, c.adr).units.map((u) => u.name)).toEqual(['section "Shape"']);
    expect(readAdr(md).units).toEqual([]);
    expect(() => parseConfig({ adr: { pattern: ['x'] } })).toThrow(/unknown field "adr.pattern"/);
    expect(() => parseConfig({ adr: { decision: 'Proposal' } })).toThrow(
      /"adr.decision" must be an array of strings/,
    );
  });
});

/** A repo with these ADR files, as the workspace. */
const repoWith = (files: Record<string, string>, config: unknown = {}): string => {
  const root = mkdtempSync(join(tmpdir(), 'archeion-adrs-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, 'docs/adr', path, '..'), { recursive: true });
    writeFileSync(join(root, 'docs/adr', path), text);
  }
  useWorkspace({ repoRoot: root, home: join(root, '.archeion'), config: parseConfig(config) });
  return root;
};

describe('ADR files and numbers (ADR 0003, amended 2026-12-02)', () => {
  it('reads the number from each built-in name and from adr.files', () => {
    expect(adrFileNumber('0007-bus.md')).toBe('0007');
    expect(adrFileNumber('7-bus.md')).toBe('7');
    expect(adrFileNumber('adr-020-name.md')).toBe('020');
    expect(adrFileNumber('ADR-7-name.md')).toBe('7');
    expect(adrFileNumber('0004-name/README.md')).toBe('0004');
    expect(adrFileNumber('README.md')).toBeUndefined();
    expect(adrFileNumber('0004-name/notes.md')).toBeUndefined();
    expect(adrFileNumber('template.md')).toBeUndefined();
    expect(adrFileNumber('RFC.031.md', ['RFC.<n>.md'])).toBe('031');
    expect(adrFileNumber('RFCx031.md', ['RFC.<n>.md'])).toBeUndefined();
    expect(adrFileNumber('dec-12-a-b.md', ['dec-<n>-*.md'])).toBe('12');
  });

  it('skips a template: a file whose name after the number is "template" (amended 2026-12-04)', () => {
    expect(adrFileNumber('0000-TEMPLATE.md')).toBeUndefined();
    expect(adrFileNumber('000-template.md')).toBeUndefined();
    expect(adrFileNumber('adr-000-Template.md')).toBeUndefined();
    expect(adrFileNumber('0000-template/README.md')).toBeUndefined();
    expect(adrFileNumber('RFC-0-template.md', ['RFC-<n>-*.md'])).toBeUndefined();
    expect(adrFileNumber('0001-templates-for-services.md')).toBe('0001');
    expect(adrFileNumber('0002-template-engine.md')).toBe('0002');
  });

  it('reads every form, in number order, and finds refs whatever their zeros', () => {
    const root = repoWith(
      {
        '10-ten.md': '# Ten\n\n## Decision\n',
        'adr-002-two.md': '# Two\n\n## Decision\n',
        '0003-three/README.md': '# Three\n\n## Decision\n',
        'RFC4.md': '# Four\n\n## Decision\n',
        'notes.md': '# Notes\n',
      },
      { adr: { files: ['RFC<n>.md'] } },
    );
    const found = readAdrs(root);
    expect([...found.values()].map((a) => a.file)).toEqual([
      'adr-002-two.md',
      '0003-three/README.md',
      'RFC4.md',
      '10-ten.md',
    ]);
    const ref = parseRef('adr/0002#decision');
    expect(ref).toMatchObject({ kind: 'adr', number: '0002' });
    expect(refLabel(ref!, found)).toBe('ADR 0002 · Decision');
    expect(refLabel(parseRef('adr/3#decision')!, found)).toBe('ADR 3 · Decision');
  });

  it('reads two files with the same number, and a ref that names the file finds one (amended 2026-12-04)', () => {
    const root = repoWith({
      '095-b.md': '# B\n\n## Decision\n',
      '095-a.md': '# A\n\n## Decision\n',
      '20230612-x.md': '# X\n\n## Decision\n',
      '20230612-y.md': '# Y\n\n## Context\n',
      '0000-TEMPLATE.md': '# Template\n\n## Decision\n',
    });
    const found = readAdrs(root);
    expect([...found.values()].map((a) => a.file)).toEqual([
      '095-a.md',
      '095-b.md',
      '20230612-x.md',
      '20230612-y.md',
    ]);
    const named = parseRef('adr/095-b#decision');
    expect(named).toEqual({ kind: 'adr', number: '095', file: '095-b', anchor: 'decision' });
    expect(refLabel(named!, found)).toBe('ADR 095 · Decision');
    expect(refUrl(named!, found, true)).toBe('../../docs/adr/095-b.md#decision');
    // A bare number two files share names neither.
    expect(refLabel(parseRef('adr/95#decision')!, found)).toBe('ADR 95');
    expect(refUrl(parseRef('adr/95#decision')!, found, true)).toBeUndefined();
    expect(refLabel(parseRef('adr/20230612-y#context')!, found)).toBe('ADR 20230612 · Context');
  });
});

const RFC_1 = '# RFC 0001: Threaded runtime\n\n## Kernel config\n\nText.\n';
const withSources = () =>
  useWorkspace({
    repoRoot: '/repo',
    home: '/repo/docs',
    config: parseConfig({
      project: 'Test',
      rulesLinesFrom: '0026',
      github: { owner: 'acme', repo: 'repo' },
      sources: { rfc: 'docs/rfcs', plan: 'docs/plans' },
    }),
  });
const sources = (): Sources =>
  new Map([
    [
      'rfc',
      new Map([
        ['0001', { name: '0001', file: '0001-threaded-runtime.md', anchors: readAnchors(RFC_1) }],
      ]),
    ],
    ['plan', new Map()],
  ]);

/** The check's messages with the first supervision rule's first (decided) event pointed at `ref`. */
const refTo = (ref: string): string[] => {
  const r = rules();
  // sup.short-runs: its decided event cites #decision, which isn't a unit, so no Rules: line names it.
  const list: unknown = raw(r.sup[1])['events'];
  if (Array.isArray(list)) raw(list[0])['ref'] = ref;
  const reg = registry(r);
  const s = sources();
  return messages(input(reg, { sources: s, readme: renderReadme(reg, adrs(), s) }));
};

describe('proposals and source documents (ADR 0003, amended 2026-11-29)', () => {
  it('lets a proposed rule have no target, and still needs one on a decided rule', () => {
    expect(
      withRule((r) => {
        r['status'] = 'proposed';
        delete r['target'];
      }, 1),
    ).toEqual([]);
    expect(withRule((r) => delete r['target'], 1)).toContainEqual(
      expect.stringContaining('a decided rule needs "target"'),
    );
  });

  it('reads a source ref, and keeps PRs in other repos and ADR refs as they were', () => {
    expect(parseRef('rfc/0001#kernel-config')).toEqual({
      kind: 'source',
      source: 'rfc',
      name: '0001',
      anchor: 'kernel-config',
    });
    expect(parseRef('plan/m4-devtools-release#scope')).toMatchObject({
      name: 'm4-devtools-release',
    });
    expect(parseRef('isoloop/isoloop#483')).toMatchObject({ kind: 'issue', number: 483 });
    expect(parseRef('adr/0007#decision')).toMatchObject({ kind: 'adr' });
    expect(parseRef('adr/7#decision')).toEqual({ kind: 'adr', number: '7', anchor: 'decision' });
    expect(parseRef('rfc/0001')).toBeUndefined();
    for (const [type, kinds] of Object.entries(REF_KINDS))
      expect(kinds.includes('source'), type).toBe(kinds.includes('adr'));
  });

  it('names a file by its leading number, or by its name without .md', () => {
    expect(sourceName('0001-threaded-runtime.md')).toBe('0001');
    expect(sourceName('m4-devtools-release.md')).toBe('m4-devtools-release');
    expect(sourceName('README.txt')).toBeUndefined();
  });

  it('checks the kind, the file and the heading of a source ref', () => {
    withSources();
    expect(refTo('rfc/0001#kernel-config')).toEqual([]);
    expect(refTo('spec/0001#kernel-config')).toContainEqual(
      expect.stringContaining(`"spec" isn't a source kind in archeion.json (rfc, plan)`),
    );
    expect(refTo('rfc/0002#kernel-config')).toContainEqual(
      expect.stringContaining('no rfc "0002" in docs/rfcs'),
    );
    expect(refTo('rfc/0001#nope')).toContainEqual(
      expect.stringContaining('no heading #nope in 0001-threaded-runtime.md'),
    );
    expect(refTo('plan/m4#scope')).toContainEqual(expect.stringContaining('no plan "m4"'));
  });

  it('links a source ref like an ADR ref, labelled with its kind', () => {
    withSources();
    const ref = parseRef('rfc/0001#kernel-config')!;
    expect(refUrl(ref, new Map(), false, sources())).toBe(
      'https://github.com/acme/repo/blob/main/docs/rfcs/0001-threaded-runtime.md#kernel-config',
    );
    expect(refUrl(ref, new Map(), true, sources())).toBe(
      '../rfcs/0001-threaded-runtime.md#kernel-config',
    );
    expect(refLabel(ref, new Map(), sources())).toBe('rfc 0001 · Kernel config');
    const r = rules();
    const list: unknown = raw(r.sup[0])['events'];
    if (Array.isArray(list)) raw(list[0])['ref'] = 'rfc/0001#kernel-config';
    const reg = registry(r);
    expect(renderReadme(reg, adrs(), sources())).toContain(
      '[rfc 0001 · Kernel config](../rfcs/0001-threaded-runtime.md#kernel-config)',
    );
    const data = raw(boardData(reg, adrs(), sources()));
    expect(raw(data['refs'])['rfc/0001#kernel-config']).toEqual({
      label: 'rfc 0001 · Kernel config',
      url: 'https://github.com/acme/repo/blob/main/docs/rfcs/0001-threaded-runtime.md#kernel-config',
    });
  });

  it('reads source folders from disk, and reports a missing folder or two files with one name', () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-sources-'));
    mkdirSync(join(root, 'docs/rfcs'), { recursive: true });
    writeFileSync(join(root, 'docs/rfcs/0001-threaded-runtime.md'), RFC_1.replace(/\n/g, '\r\n'));
    writeFileSync(join(root, 'docs/rfcs/0001-again.md'), '# Again\n');
    writeFileSync(join(root, 'docs/rfcs/notes.txt'), 'not a document');
    useWorkspace({
      repoRoot: root,
      home: join(root, '.archeion'),
      config: parseConfig({ sources: { rfc: 'docs/rfcs', plan: 'docs/plans' } }),
    });
    const s = readSources(root);
    expect([...s.get('rfc')!.keys()]).toEqual(['0001']);
    expect(s.get('rfc')!.get('0001')!.file).toBe('0001-again.md');
    expect(sourceProblems(root).map((p) => `${p.file}: ${p.message}`)).toEqual([
      'docs/rfcs/0001-threaded-runtime.md: rfc/0001 also names 0001-again.md',
      `docs/plans: the "plan" source folder doesn't exist`,
    ]);
  });

  it('refuses a malformed sources config', () => {
    expect(parseConfig({ sources: { rfc: 'docs/rfcs' } }).sources).toEqual({ rfc: 'docs/rfcs' });
    expect(() => parseConfig({ sources: { adr: 'docs/adr' } })).toThrow(/isn't a source kind/);
    expect(() => parseConfig({ sources: { RFC: 'docs/rfcs' } })).toThrow(/kebab-case/);
    expect(() => parseConfig({ sources: { rfc: 3 } })).toThrow(/must be a folder path/);
    expect(() => parseConfig({ sources: [] })).toThrow(/must be an object/);
  });
});
