// The Hive's links in view (grill Q13–Q14): a key too common to draw across the whole
// registry is judged again on the rules in view, and a key still over the cap is drawn
// only when the reader asks for it. The view script runs in a VM, the same file the
// page inlines, with a stand-in for the shell.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { BOARD_DIR, DS_JS } from './build.ts';

interface Link {
  a: string;
  b: string;
  kind: string;
  asked?: boolean;
}
interface Common {
  key: string;
  kind: string;
  inView: number;
  asked: boolean;
}
interface Out {
  across: Link[];
  common: (Common & { pairs: number })[];
  inside: Record<string, number>;
}
type Fn = (o: {
  links: Link[];
  tooCommon: { kind: string; key: string; rules: number; ids: string[] }[];
  kinds: string[];
  shown: Set<string>;
  conceptOf: (id: string) => string;
  cap: number;
  asked: Set<string>;
}) => Out;

const isOut = (v: unknown): v is Out =>
  typeof v === 'object' && v !== null && Array.isArray(Reflect.get(v, 'across'));

function load(): Fn {
  const ctx = createContext({});
  for (const f of DS_JS) runInContext(readFileSync(join(BOARD_DIR, 'ds', f), 'utf8'), ctx);
  runInContext('globalThis.Rules = { view: (v) => { globalThis.__hive = v; } };', ctx);
  runInContext(readFileSync(join(BOARD_DIR, 'views', 'hive.js'), 'utf8'), ctx);
  const v: unknown = runInContext('globalThis.__hive', ctx);
  const fn: unknown = typeof v === 'object' && v !== null ? Reflect.get(v, 'linksInView') : null;
  if (typeof fn !== 'function') throw new Error('the hive view has no linksInView()');
  return (o) => {
    const out: unknown = Reflect.apply(fn, undefined, [o]);
    if (!isOut(out)) throw new Error('linksInView() returned something else');
    return out;
  };
}
const linksInView = load();

// Six rules over three concepts; one section key shared by all six, over a cap of 3.
const ids = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2'];
const conceptOf = (id: string) => id[0]!;
const base = {
  links: [{ a: 'a1', b: 'b1', kind: 'related' }],
  tooCommon: [{ kind: 'section', key: 'adr/0001#x', rules: 6, ids }],
  kinds: ['related', 'section', 'symbol', 'code'],
  conceptOf,
  cap: 3,
  asked: new Set<string>(),
};

describe('the Hive, links in view', () => {
  it('lists a key still over the cap in view, with its count in view, and draws none of it', () => {
    const out = linksInView({ ...base, shown: new Set(ids) });
    expect(out.common).toEqual([
      expect.objectContaining({ key: 'adr/0001#x', inView: 6, asked: false }),
    ]);
    expect(out.across.filter((l) => l.kind === 'section')).toEqual([]);
  });

  it('draws a key that the rules in view bring under the cap, across concepts only', () => {
    const out = linksInView({ ...base, shown: new Set(['a1', 'a2', 'b1']) });
    expect(out.common).toEqual([]);
    const section = out.across.filter((l) => l.kind === 'section').map((l) => `${l.a}-${l.b}`);
    // a1–b1 and a2–b1 cross concepts; a1–a2 doesn't.
    expect(section.toSorted()).toEqual(['a1-b1', 'a2-b1']);
  });

  it('draws a key over the cap when the reader asks, marked as asked', () => {
    const asked = new Set(['section adr/0001#x']);
    const out = linksInView({ ...base, shown: new Set(ids), asked });
    expect(out.common[0]?.asked).toBe(true);
    const section = out.across.filter((l) => l.kind === 'section');
    // 15 pairs of 6 rules, less the 3 inside one concept.
    expect(section).toHaveLength(12);
    expect(section.every((l) => l.asked)).toBe(true);
  });

  it('says what drawing a key would add: its links across concepts in view', () => {
    const out = linksInView({ ...base, shown: new Set(ids) });
    expect(out.common[0]?.pairs).toBe(12);
  });

  it('counts the links in view that stay inside one concept, per kind', () => {
    const links = [
      { a: 'a1', b: 'a2', kind: 'related' },
      { a: 'b1', b: 'b2', kind: 'related' },
      { a: 'a1', b: 'b1', kind: 'related' },
    ];
    // The section key is under the cap of 3 in view: a1–a2 stays inside "a".
    const out = linksInView({ ...base, links, shown: new Set(['a1', 'a2', 'b1']) });
    expect(out.inside).toEqual({ related: 1, section: 1 });
  });

  it('leaves out a key whose rules in view are all in one concept', () => {
    const out = linksInView({ ...base, cap: 1, shown: new Set(['a1', 'a2']) });
    expect(out.common).toEqual([]);
  });

  it('keeps the build’s links among the rules in view, and drops the rest', () => {
    expect(linksInView({ ...base, shown: new Set(ids) }).across).toEqual([
      { a: 'a1', b: 'b1', kind: 'related' },
    ]);
    // a1–b1 is out of view; the shared key's 2 rules in view are linked.
    expect(
      linksInView({ ...base, shown: new Set(['a1', 'c1']) }).across.map(
        (l) => `${l.kind} ${l.a}-${l.b}`,
      ),
    ).toEqual(['section a1-c1']);
  });
});
