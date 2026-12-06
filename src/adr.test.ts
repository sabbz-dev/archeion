/** Reader cases from ADR 0009, amended 2026-12-06, that the fixture's files don't show alone. */
import { describe, expect, it } from 'vitest';
import { diffAdr, readAdr } from './adr.ts';

const units = (md: string) => readAdr(md).units.map((u) => `${u.line} ${u.kind} ${u.name}`);

describe('dated update headings', () => {
  it('reads an UPDATE heading under the decision section as an amendment unit, not a note', () => {
    const md = [
      '## Decision',
      '',
      'Use a queue.',
      '',
      '### UPDATE 2026-01-05',
      '',
      'The queue is now durable.',
    ].join('\n');
    expect(units(md)).toEqual([
      '1 decision section "Decision"',
      '5 amendment amendment "UPDATE 2026-01-05"',
    ]);
    expect(readAdr(md).units[0]!.notes).toEqual([]);
  });

  it('needs a date: an undated update heading is an ordinary heading', () => {
    const md = ['## Decision', '', 'Use a queue.', '', '## Updates', '', 'None yet.'].join('\n');
    expect(units(md)).toEqual(['1 decision section "Decision"']);
  });

  it('reads Note and Clarification headings as clarifications', () => {
    const md = ['## Note (2026-02-01)', '', 'Retries are capped.'].join('\n');
    expect(units(md)).toEqual(['1 clarification clarification "Note (2026-02-01)"']);
  });

  it('keeps a whole unit when the update has no sub-headings', () => {
    const md = ['## Addendum 2026-03-01', '', 'One more thing.', '', '## Context', ''].join('\n');
    expect(readAdr(md).units.map((u) => [u.line, u.end])).toEqual([[1, 4]]);
  });
});

describe('dated notes outside the units', () => {
  const before = [
    '## Decision',
    '',
    'Use a queue.',
    '',
    '## Consequences',
    '',
    '- Writers wait less.',
    '- Note (2026-04-02): consumers must be idempotent.',
    '  Retries happen at most `3` times.',
    '- Ordering is per key.',
  ].join('\n');

  it('reads the note and its continuation as one clarification unit', () => {
    const u = readAdr(before).units.find((x) => x.kind === 'clarification')!;
    expect([u.line, u.end, u.name]).toEqual([8, 9, 'clarification "Note (2026-04-02)"']);
  });

  it('matches the note across versions by its lead', () => {
    const after = before.replace('must be idempotent', 'have to be idempotent');
    expect(diffAdr(before, after).units).toEqual([
      expect.objectContaining({
        before: 'item: clarification "Note (2026-04-02)"',
        after: 'item: clarification "Note (2026-04-02)"',
        kind: 'reworded',
      }),
    ]);
  });

  it('leaves a note inside a unit as that unit’s inline note', () => {
    const md = [
      '## Decision',
      '',
      'Use a queue.',
      '',
      'Update from 2026-05-01: it is durable.',
    ].join('\n');
    const r = readAdr(md);
    expect(units(md)).toEqual(['1 decision section "Decision"']);
    expect(r.units[0]!.notes).toEqual([{ line: 5, date: '2026-05-01' }]);
  });

  it('leaves the status and the changelog to the status and the change markers', () => {
    const md = [
      '## Status',
      '',
      'Accepted',
      '',
      'Amended 2026-06-01 by a later ADR.',
      '',
      '## Changelog',
      '',
      '- Update 2026-06-01: retries capped',
    ].join('\n');
    expect(readAdr(md).units).toEqual([]);
  });
});

describe('design sections', () => {
  it('reads "Design" and "Detailed Design" as decision sections, and nothing that only starts so', () => {
    const md = [
      '## Design',
      '',
      'a',
      '',
      '## Detailed Design',
      '',
      'b',
      '',
      '## Design Goals',
      '',
      'c',
    ].join('\n');
    expect(readAdr(md).sections.map((s) => [s.heading, s.kind])).toEqual([
      ['Design', 'decision'],
      ['Detailed Design', 'decision'],
      ['Design Goals', 'other'],
    ]);
  });
});
