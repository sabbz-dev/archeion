// The page's date range (ADR 0008, amended 2026-11-30): the buckets by span (days,
// Monday weeks, months), picking and snapping a handle, stepping, the URL's `from`
// and `to`, the readout, and What changed's net difference. The browser scripts run
// in a VM, the same files the page inlines.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { BOARD_DIR, DS_JS } from './build.ts';

interface Bucket {
  start: string;
  end: string;
  n: number;
}
interface Axis {
  first: string;
  last: string;
  kind: string;
  days: number;
  buckets: Bucket[];
}
interface Range {
  from: string | null;
  to: string | null;
}
interface RangeApi {
  axis: (o: {
    first: string;
    last: string;
    dates?: string[];
    releases?: { date: string; label: string }[];
  }) => Axis;
  kindFor: (span: number) => string;
  bucketStart: (d: string, kind: string) => string;
  bucketEnd: (d: string, kind: string) => string;
  pick: (ax: Axis, x: number, edge: string) => string;
  step: (ax: Axis, d: string, edge: string, dir: number) => string;
  release: (ax: Axis, d: string, dir: number) => string;
  label: (ax: Axis, d: string, edge: string) => string;
  span: (from: string, to: string) => string;
  parse: (search: string, ax: Axis) => Range;
  serialise: (search: string, r: Range) => string;
}
type Snap = { status: string; statement: string } | undefined;
const RANGE_FNS = [
  'axis',
  'kindFor',
  'bucketStart',
  'bucketEnd',
  'pick',
  'step',
  'release',
  'label',
  'span',
  'parse',
  'serialise',
];
function isRangeApi(v: unknown): v is RangeApi {
  return (
    typeof v === 'object' &&
    v !== null &&
    RANGE_FNS.every((k) => typeof Reflect.get(v, k) === 'function')
  );
}
const snap = (status: string, statement = 'x') => ({ status, statement });

function load(): { range: RangeApi; changeOf: (a: Snap, b: Snap) => string | null } {
  const ctx = createContext({ URLSearchParams });
  for (const f of DS_JS) runInContext(readFileSync(join(BOARD_DIR, 'ds', f), 'utf8'), ctx);
  runInContext(readFileSync(join(BOARD_DIR, 'shell.js'), 'utf8'), ctx);
  const range: unknown = runInContext('AR.range', ctx);
  const changeOf: unknown = runInContext('Rules.changeOf', ctx);
  if (!isRangeApi(range)) throw new Error('no AR.range');
  if (typeof changeOf !== 'function') throw new Error('no Rules.changeOf');
  return {
    range,
    changeOf: (a, b) => {
      const out: unknown = Reflect.apply(changeOf, undefined, [a, b]);
      return typeof out === 'string' ? out : null;
    },
  };
}
const { range: R, changeOf } = load();

describe('buckets', () => {
  it('steps by days up to 92 days, by weeks up to two years, then by months', () => {
    expect(R.kindFor(92)).toBe('day');
    expect(R.kindFor(93)).toBe('week');
    expect(R.kindFor(730)).toBe('week');
    expect(R.kindFor(731)).toBe('month');
  });
  it('starts weeks on Monday and months on the first', () => {
    expect(R.bucketStart('2026-11-29', 'week')).toBe('2026-11-23'); // a Sunday
    expect(R.bucketStart('2026-11-23', 'week')).toBe('2026-11-23'); // a Monday
    expect(R.bucketEnd('2026-11-23', 'week')).toBe('2026-11-29');
    expect(R.bucketStart('2026-02-17', 'month')).toBe('2026-02-01');
    expect(R.bucketEnd('2026-02-17', 'month')).toBe('2026-02-28');
    expect(R.bucketEnd('2028-02-03', 'month')).toBe('2028-02-29');
  });
  it('clamps the first and last buckets to the history and counts events per bucket', () => {
    const ax = R.axis({
      first: '2026-01-07',
      last: '2026-06-30',
      dates: ['2026-01-07', '2026-01-08', '2026-06-30'],
    });
    expect(ax.kind).toBe('week');
    expect(ax.buckets[0]).toEqual({ start: '2026-01-07', end: '2026-01-11', n: 2 });
    expect(ax.buckets.at(-1)?.end).toBe('2026-06-30');
    expect(ax.buckets.at(-1)?.n).toBe(1);
  });
});

describe('picking and stepping', () => {
  const days = R.axis({
    first: '2026-11-01',
    last: '2026-11-30',
    releases: [{ date: '2026-11-23', label: 'v0.1.0' }],
  });
  const weeks = R.axis({
    first: '2026-01-05',
    last: '2026-12-27',
    releases: [{ date: '2026-06-10', label: 'v1.0.0' }],
  });
  it('takes the start or the end of the bucket under the pointer', () => {
    expect(R.pick(days, 0, 'start')).toBe('2026-11-01');
    expect(R.pick(days, 1, 'end')).toBe('2026-11-30');
    expect(R.pick(days, 10.5 / 30, 'start')).toBe('2026-11-11');
    expect(R.pick(days, 10.5 / 30, 'end')).toBe('2026-11-11');
    // Week buckets: a point inside a week takes its Monday or its Sunday.
    const x = (31 + 2) / weeks.days; // 2026-02-07, a Saturday
    expect(R.pick(weeks, x, 'start')).toBe('2026-02-02');
    expect(R.pick(weeks, x, 'end')).toBe('2026-02-08');
  });
  it("snaps to a release's own day within half a bucket", () => {
    const at = (d: number) => d / weeks.days;
    // 2026-06-10 is day 156 from 2026-01-05; a point two days off snaps to it.
    expect(R.pick(weeks, at(158), 'start')).toBe('2026-06-10');
    expect(R.pick(weeks, at(158), 'end')).toBe('2026-06-10');
    // Five days off is more than half a week: the bucket's edge.
    expect(R.pick(weeks, at(162), 'start')).toBe('2026-06-15');
  });
  it('steps a bucket, or to the next release', () => {
    expect(R.step(days, '2026-11-10', 'start', 1)).toBe('2026-11-11');
    expect(R.step(days, '2026-11-01', 'start', -1)).toBe('2026-11-01');
    expect(R.step(weeks, '2026-02-04', 'start', -1)).toBe('2026-02-02');
    expect(R.step(weeks, '2026-02-02', 'start', 1)).toBe('2026-02-09');
    expect(R.step(weeks, '2026-02-08', 'end', 1)).toBe('2026-02-15');
    expect(R.release(days, '2026-11-01', 1)).toBe('2026-11-23');
    expect(R.release(days, '2026-11-23', 1)).toBe('2026-11-23');
  });
  it('names a handle by its release, its whole bucket or its day', () => {
    expect(R.label(days, '2026-11-23', 'end')).toBe('v0.1.0 · 23 Nov');
    expect(R.label(days, '2026-11-17', 'start')).toBe('17 Nov 2026');
    expect(R.label(weeks, '2026-02-02', 'start')).toBe('Week of 2 Feb 2026');
    expect(R.label(weeks, '2026-02-08', 'end')).toBe('Week of 2 Feb 2026');
    expect(R.label(weeks, '2026-02-04', 'start')).toBe('4 Feb 2026');
    const months = R.axis({ first: '2024-01-01', last: '2026-12-31' });
    expect(R.label(months, '2025-03-01', 'start')).toBe('Mar 2025');
    expect(R.span('2026-11-17', '2026-11-23')).toBe('17–23 Nov');
    expect(R.span('2026-11-28', '2026-12-03')).toBe('28 Nov – 3 Dec');
  });
});

describe('the URL', () => {
  const ax = R.axis({ first: '2026-11-01', last: '2026-11-30' });
  it('reads from and to, leaving defaults, junk and a reversed range out', () => {
    expect(R.parse('?from=2026-11-17&to=2026-11-23', ax)).toEqual({
      from: '2026-11-17',
      to: '2026-11-23',
    });
    expect(R.parse('?from=2026-11-01&to=2026-11-30', ax)).toEqual({ from: null, to: null });
    expect(R.parse('?from=yesterday&to=2026-13-40', ax)).toEqual({ from: null, to: null });
    expect(R.parse('?from=2026-10-01&to=2027-01-01', ax)).toEqual({ from: null, to: null });
    expect(R.parse('?from=2026-11-20&to=2026-11-10', ax)).toEqual({
      from: null,
      to: '2026-11-10',
    });
  });
  it('writes only what differs from the defaults, keeping other parameters', () => {
    expect(R.serialise('', { from: null, to: null })).toBe('');
    expect(R.serialise('?x=1', { from: '2026-11-17', to: null })).toBe('?x=1&from=2026-11-17');
    expect(R.serialise('?from=2026-11-17&to=2026-11-23', { from: null, to: null })).toBe('');
    const r = { from: '2026-11-17', to: '2026-11-23' };
    expect(R.parse(R.serialise('', r), ax)).toEqual(r);
  });
});

describe("What changed's net difference", () => {
  it('names a rule new, ended, re-statused or reworded, and a round trip nothing', () => {
    expect(changeOf(undefined, snap('active'))).toBe('added');
    expect(changeOf(snap('active'), snap('superseded'))).toBe('ended');
    expect(changeOf(snap('proposed'), snap('active'))).toBe('status');
    expect(changeOf(snap('active', 'a'), snap('active', 'b'))).toBe('wording');
    expect(changeOf(snap('active', 'a'), snap('active', 'a'))).toBeNull();
    expect(changeOf(snap('active'), undefined)).toBeNull();
  });
});
