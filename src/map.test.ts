// The Map tab's layout (ADR 0008, decision 9): deterministic, every rule placed,
// regions apart, and fast enough at 2,000 rules. The view script runs in a VM,
// the same file the page inlines, with a stand-in for the shell.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { BOARD_DIR, DS_JS } from './build.ts';

interface Rule {
  id: string;
  concept: string;
}
interface Link {
  a: string;
  b: string;
  kind: string;
}
interface Region {
  id: string;
  x: number;
  y: number;
  r: number;
  count: number;
}
interface Layout {
  pos: Record<string, [number, number]>;
  regions: Region[];
  degree: Record<string, number>;
  bounds: [number, number, number, number];
}
type LayoutFn = (o: {
  rules: Rule[];
  concepts: { id: string }[];
  links: Link[];
  pitch: number;
  pad: number;
  gap: number;
  labelBand: number;
}) => Layout;

function loadLayout(): LayoutFn {
  const ctx = createContext({});
  for (const f of DS_JS) runInContext(readFileSync(join(BOARD_DIR, 'ds', f), 'utf8'), ctx);
  runInContext('globalThis.Rules = { view: (v) => { globalThis.__map = v; } };', ctx);
  runInContext(readFileSync(join(BOARD_DIR, 'views', 'map.js'), 'utf8'), ctx);
  const v: unknown = runInContext('globalThis.__map', ctx);
  if (typeof v !== 'object' || v === null) throw new Error('map.js registered no view');
  const fn: unknown = Reflect.get(v, 'layout');
  if (typeof fn !== 'function') throw new Error('the map view has no layout()');
  return (o) => {
    const out: unknown = Reflect.apply(fn, undefined, [o]);
    if (!isLayout(out)) throw new Error('layout() returned something else');
    return out;
  };
}
function isLayout(v: unknown): v is Layout {
  return (
    typeof v === 'object' &&
    v !== null &&
    Array.isArray(Reflect.get(v, 'regions')) &&
    Array.isArray(Reflect.get(v, 'bounds')) &&
    typeof Reflect.get(v, 'pos') === 'object' &&
    typeof Reflect.get(v, 'degree') === 'object'
  );
}
const layout = loadLayout();
const GEO = { pitch: 9, pad: 14, gap: 12, labelBand: 16 };

/** A registry of `n` rules in `c` concepts with about `perRule` links each, from a fixed seed. */
function synthetic(n: number, c: number, perRule: number) {
  let s = 42;
  const rand = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const concepts = Array.from({ length: c }, (_, i) => ({ id: `c${i}` }));
  const rules: Rule[] = Array.from({ length: n }, (_, i) => ({
    id: `r${i}`,
    concept: `c${Math.floor(rand() * rand() * c)}`,
  }));
  const kinds = ['related', 'section', 'symbol', 'code'];
  const links: Link[] = [];
  for (let i = 0; i < n * perRule; i++) {
    const a = rules[Math.floor(rand() * n)]!;
    const near = rand() < 0.7;
    const pool = near ? rules.filter((r) => r.concept === a.concept) : rules;
    const b = pool[Math.floor(rand() * pool.length)]!;
    if (a.id !== b.id) links.push({ a: a.id, b: b.id, kind: kinds[i % kinds.length]! });
  }
  return { rules, concepts, links };
}

describe('the map layout', () => {
  const data = synthetic(2000, 24, 4);

  it('places every rule, the same way every time', () => {
    const one = layout({ ...data, ...GEO });
    const two = layout({ ...data, ...GEO });
    expect(Object.keys(one.pos)).toHaveLength(2000);
    expect(JSON.stringify(two)).toBe(JSON.stringify(one));
  });

  it('keeps regions apart, and every rule inside its own region', () => {
    const m = layout({ ...data, ...GEO });
    for (let i = 0; i < m.regions.length; i++)
      for (let j = i + 1; j < m.regions.length; j++) {
        const a = m.regions[i]!;
        const b = m.regions[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
      }
    const region = Object.fromEntries(m.regions.map((r) => [r.id, r]));
    for (const r of data.rules) {
      const g = region[r.concept]!;
      const [x, y] = m.pos[r.id]!;
      expect(Math.hypot(x - g.x, y - g.y)).toBeLessThan(g.r);
    }
  });

  it('puts the most connected rule of a region at its centre', () => {
    const m = layout({ ...data, ...GEO });
    for (const g of m.regions) {
      const ids = data.rules.filter((r) => r.concept === g.id).map((r) => r.id);
      const centre = ids.reduce((best, id) => {
        const [x, y] = m.pos[id]!;
        const [bx, by] = m.pos[best]!;
        return Math.hypot(x - g.x, y - g.y) < Math.hypot(bx - g.x, by - g.y) ? id : best;
      }, ids[0]!);
      expect(m.degree[centre]).toBe(Math.max(...ids.map((id) => m.degree[id]!)));
    }
  });

  it('lays out 2,000 rules quickly', () => {
    const t0 = performance.now();
    layout({ ...data, ...GEO });
    const ms = performance.now() - t0;
    console.log(`map layout: 2,000 rules, ${data.links.length} links, ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(500);
  });

  it('copes with no rules', () => {
    const m = layout({ rules: [], concepts: [], links: [], ...GEO });
    expect(m.regions).toEqual([]);
    expect(m.bounds).toEqual([0, 0, 0, 0]);
  });
});
