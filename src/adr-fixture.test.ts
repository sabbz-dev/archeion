/**
 * The hand-labelled ADR fixture (ADR 0009): what `src/adr.ts` must read from
 * each case. Until the parser exists, these tests hold the labels to the
 * files they describe, so a label can't point at the wrong line.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diffAdr, readAdr, readAnchors, unruledSections } from './adr.ts';

const ROOT = join(import.meta.dirname, '..', 'test', 'fixtures', 'adr');

interface UnitsCase {
  /** Absent for Archeion's house style; otherwise the template the case imitates. */
  template?: string;
  status?: { form: string; value: string };
  markers?: { line: number; kind: string; date: string | null }[];
  sections: { line: number; heading: string; kind: string }[];
  units: {
    line: number;
    kind: 'decision' | 'amendment' | 'clarification';
    number: number | null;
    heading: string | null;
    anchor: string | null;
    rules: string[];
    notes: { line: number; date: string }[];
  }[];
  unparsed: { from: number; to: number; what: string }[];
}

interface ChangesCase {
  units: { before: string | null; after: string | null; kind: string }[];
  outside: { what: string; kind: string }[];
}

const STATUS_FORMS = ['bullet', 'line', 'section', 'front matter'];
const MARKER_KINDS = ['amends', 'amended-by', 'superseded-by', 'changelog'];
const SECTION_KINDS = ['context', 'decision', 'consequences', 'alternatives', 'other'];
const CHANGE_KINDS = ['cosmetic', 'reworded', 'changed', 'added', 'removed', 'status'];

const cases = (kind: string) =>
  readdirSync(join(ROOT, kind))
    .filter((d) => !d.startsWith('.'))
    .toSorted();
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8');
const json = (...p: string[]): unknown => JSON.parse(read(...p));

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isArr = (x: unknown, each: (y: unknown) => boolean): boolean =>
  Array.isArray(x) && x.every(each);
const isNum = (x: unknown) => typeof x === 'number';
const isStr = (x: unknown) => typeof x === 'string';
const orNull = (f: (x: unknown) => boolean) => (x: unknown) => x === null || f(x);

function isUnitsCase(x: unknown): x is UnitsCase {
  return (
    isObj(x) &&
    isArr(
      x['sections'],
      (s) => isObj(s) && isNum(s['line']) && isStr(s['heading']) && isStr(s['kind']),
    ) &&
    isArr(
      x['units'],
      (u) =>
        isObj(u) &&
        isNum(u['line']) &&
        isStr(u['kind']) &&
        orNull(isNum)(u['number']) &&
        orNull(isStr)(u['heading']) &&
        orNull(isStr)(u['anchor']) &&
        isArr(u['rules'], isStr) &&
        isArr(u['notes'], (n) => isObj(n) && isNum(n['line']) && isStr(n['date'])),
    ) &&
    isArr(
      x['unparsed'],
      (b) => isObj(b) && isNum(b['from']) && isNum(b['to']) && isStr(b['what']),
    ) &&
    (x['template'] === undefined || isStr(x['template'])) &&
    (x['status'] === undefined ||
      (isObj(x['status']) && isStr(x['status']['form']) && isStr(x['status']['value']))) &&
    (x['markers'] === undefined ||
      isArr(
        x['markers'],
        (m) => isObj(m) && isNum(m['line']) && isStr(m['kind']) && orNull(isStr)(m['date']),
      ))
  );
}

function isChangesCase(x: unknown): x is ChangesCase {
  return (
    isObj(x) &&
    isArr(
      x['units'],
      (u) =>
        isObj(u) && orNull(isStr)(u['before']) && orNull(isStr)(u['after']) && isStr(u['kind']),
    ) &&
    isArr(x['outside'], (o) => isObj(o) && isStr(o['what']) && isStr(o['kind']))
  );
}

function load<T>(guard: (x: unknown) => x is T, ...p: string[]): T {
  const x = json(...p);
  if (!guard(x)) throw new Error(`${p.join('/')} doesn't have the expected shape`);
  return x;
}

describe('ADR fixture: units', () => {
  for (const c of cases('units')) {
    describe(c, () => {
      const md = read('units', c, 'adr.md');
      const lines = md.split('\n');
      const exp = load(isUnitsCase, 'units', c, 'expected.json');
      const anchors = readAnchors(md);

      it('names each section on its heading line, with a known kind', () => {
        for (const s of exp.sections) {
          expect(lines[s.line - 1]).toMatch(/^## /);
          expect(SECTION_KINDS).toContain(s.kind);
        }
      });

      it('puts each unit on a heading, a numbered item or a dated note, with an anchor that exists', () => {
        for (const u of exp.units) {
          const line = lines[u.line - 1]!;
          if (u.anchor === null && u.number !== null) expect(line).toMatch(/^\d+\.\s/);
          else if (u.anchor === null) expect(line).toMatch(/^[-*>]?\s*[*_]*\w+.*\d{4}-\d{2}-\d{2}/);
          else {
            expect(line).toMatch(/^#{2,6}\s/);
            expect(anchors.has(u.anchor)).toBe(true);
          }
        }
      });

      it('takes every rule id from a Rules: line, and every note from a dated line', () => {
        const ruled = lines.filter((l) => /^\s*Rules:/.test(l)).join('\n');
        for (const u of exp.units) {
          for (const id of u.rules) expect(ruled).toContain('`' + id + '`');
          for (const n of u.notes) expect(lines[n.line - 1]!.toLowerCase()).toContain(n.date);
        }
      });

      it('marks unparsed blocks inside the file', () => {
        for (const b of exp.unparsed) {
          expect(b.from).toBeGreaterThan(0);
          expect(b.to).toBeGreaterThanOrEqual(b.from);
          expect(b.to).toBeLessThanOrEqual(lines.length);
        }
      });

      it('names its status form and markers on lines of the file', () => {
        if (exp.status) expect(STATUS_FORMS).toContain(exp.status.form);
        for (const m of exp.markers ?? []) {
          expect(MARKER_KINDS).toContain(m.kind);
          expect(lines[m.line - 1]!.trim()).not.toBe('');
          if (m.date !== null) expect(lines[m.line - 1]).toContain(m.date);
        }
      });

      it.skipIf(exp.template !== undefined)(
        'agrees with the Rules: line check on which units have no line',
        () => {
          expect(unruledSections(md).length).toBe(
            exp.units.filter((u) => u.rules.length === 0).length,
          );
        },
      );

      it('is read the same way by src/adr.ts', () => {
        const got = readAdr(md);
        expect(got.sections.map(({ line, heading, kind }) => ({ line, heading, kind }))).toEqual(
          exp.sections,
        );
        expect(
          got.units.map(({ line, kind, number, heading, anchor, rules, notes }) => ({
            line,
            kind,
            number,
            heading,
            anchor,
            rules,
            notes,
          })),
        ).toEqual(exp.units);
        expect(got.unparsed).toEqual(exp.unparsed);
        if (exp.status)
          expect({ form: got.status?.form, value: got.status?.value }).toEqual(exp.status);
        expect(got.markers).toEqual(exp.markers ?? []);
      });
    });
  }
});

/** A unit change's place in a sorted list. */
const order = (x: { before: string | null; after: string | null }) =>
  `${x.before ?? ''}>${x.after ?? ''}`;

describe('ADR fixture: changes', () => {
  for (const c of cases('changes')) {
    describe(c, () => {
      const before = readAnchors(read('changes', c, 'before.md'));
      const after = readAnchors(read('changes', c, 'after.md'));
      const exp = load(isChangesCase, 'changes', c, 'expected.json');

      it('has a before and an after that differ', () => {
        expect(existsSync(join(ROOT, 'changes', c, 'before.md'))).toBe(true);
        expect(read('changes', c, 'before.md')).not.toBe(read('changes', c, 'after.md'));
      });

      it('names units by anchors that exist on their side, with a known kind', () => {
        for (const u of exp.units) {
          if (u.before !== null) expect(before.has(u.before)).toBe(true);
          if (u.after !== null) expect(after.has(u.after)).toBe(true);
          expect(CHANGE_KINDS).toContain(u.kind);
          expect(u.kind === 'added').toBe(u.before === null);
          expect(u.kind === 'removed').toBe(u.after === null);
        }
        for (const o of exp.outside) expect(CHANGE_KINDS).toContain(o.kind);
      });

      it('gets the same change kinds from src/adr.ts', () => {
        const got = diffAdr(read('changes', c, 'before.md'), read('changes', c, 'after.md'));
        const units = got.units.map(({ before: b, after: a, kind }) => ({
          before: b,
          after: a,
          kind,
        }));
        expect(units.toSorted((x, y) => order(x).localeCompare(order(y)))).toEqual(
          exp.units.toSorted((x, y) => order(x).localeCompare(order(y))),
        );
        expect(got.outside.toSorted((x, y) => x.what.localeCompare(y.what))).toEqual(
          exp.outside.toSorted((x, y) => x.what.localeCompare(y.what)),
        );
      });
    });
  }
});
