import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { NO_NAMES } from './adr.ts';
import { formatTriage, triage, type TriageInput } from './triage.ts';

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
    expect(t.version).toBe(1);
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
    expect(t).toMatchObject({ version: 1 });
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
