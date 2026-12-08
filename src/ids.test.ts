import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECK_IDS, checkIds, ID_AREAS, isCheckId } from './ids.ts';

const ID = /^([a-z]+)\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe('check ids', () => {
  it('are <area>.<kebab-case>, in a known area, each once', () => {
    const ids = checkIds();
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      const m = ID.exec(id);
      expect(m, id).not.toBeNull();
      expect(ID_AREAS, id).toContain(m![1]);
    }
    expect(isCheckId('readme.out-of-date')).toBe(true);
    expect(isCheckId('toString')).toBe(false);
  });

  it('are listed in docs/spec.md exactly, each with its class and format (ADR 0011, amended)', () => {
    const spec = readFileSync(join(import.meta.dirname, '..', 'docs', 'spec.md'), 'utf8');
    const table = spec.slice(spec.indexOf('\n## Checks\n'));
    const rows = [...table.matchAll(/^\| `([a-z]+\.[a-z0-9-]+)` \| ([a-z]+) \| *(\d*) *\|/gm)].map(
      (m) => ({ id: m[1]!, class: m[2]!, since: m[3] === '' ? undefined : Number(m[3]) }),
    );
    expect(rows.map((r) => r.id)).toEqual(checkIds());
    for (const r of rows) {
      if (!isCheckId(r.id)) throw new Error(`${r.id} isn't a check id`);
      const info: { class: string; since?: number } = CHECK_IDS[r.id];
      expect({ class: r.class, since: r.since }, r.id).toEqual({
        class: info.class,
        since: info.since,
      });
    }
  });

  it('each has a class and says what it catches', () => {
    for (const [id, v] of Object.entries(CHECK_IDS)) {
      expect(['format', 'change', 'generated', 'environment'], id).toContain(v.class);
      expect(v.what.length, id).toBeGreaterThan(0);
    }
  });

  // The test that docs/spec.md lists exactly these ids lands with the spec (step D).
  it('is used by the code: every id is raised somewhere, and no raised id is unknown', () => {
    const dir = import.meta.dirname;
    const code = readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'ids.ts')
      .map((f) => readFileSync(join(dir, f), 'utf8'))
      .join('\n');
    const quoted = new Set(
      [...code.matchAll(/'([a-z]+\.[a-z0-9-]+)'/g)].map((m) => m[1]!).filter((s) => ID.test(s)),
    );
    for (const id of checkIds()) expect(quoted, id).toContain(id);
    const areas = new Set<string>(ID_AREAS);
    for (const q of quoted)
      if (areas.has(q.split('.')[0]!) && !q.endsWith('.json') && !q.endsWith('.md'))
        expect(isCheckId(q), q).toBe(true);
  });
});
