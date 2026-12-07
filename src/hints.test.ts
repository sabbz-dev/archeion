import { describe, expect, it } from 'vitest';
import { NO_NAMES, readAdr } from './adr.ts';
import { parseConfig } from './config.ts';
import { factHints, hintLines, NO_HINT_WORDS, type HintWords } from './hints.ts';
import { triage } from './triage.ts';

/** An ADR whose decision section is `body`, read as triage reads it. */
function hintsOf(body: string[], words: HintWords = NO_HINT_WORDS) {
  const md = ['# ADR 0003: Workers', '', '## Decision', '', ...body, ''].join('\n');
  const out = triage({
    adrDir: 'docs/adr',
    names: { ...NO_NAMES, hints: words },
    rulesLinesFrom: '',
    rules: [],
    files: [{ path: 'docs/adr/0003-workers.md', base: undefined, head: md }],
    base: null,
    notes: [],
  });
  const lines = md.split('\n');
  return out.adrs[0]!.units.flatMap((u) =>
    u.blocks.map((b) => ({ text: lines[b.line - 1]!.trim(), fact: b.fact, rule: b.rule })),
  );
}

const ruleOf = (hints: { text: string; rule: string | null }[], text: string) =>
  hints.find((h) => h.text === text)?.rule;

describe('fact-block hints (ADR 0010)', () => {
  it('leaves a plain decision as a fact', () => {
    const h = hintsOf(['A worker restarts up to `3` times.']);
    expect(h).toEqual([{ text: 'A worker restarts up to `3` times.', fact: true, rule: null }]);
  });

  it('rule 1: sets aside a block that only says None', () => {
    expect(ruleOf(hintsOf(['None.']), 'None.')).toBe('empty');
  });

  it("rule 2: sets aside a unit's first block that says how it was decided", () => {
    const h = hintsOf(['Accepted 2026-12-07 (#12). Settled in review.', '', 'Workers restart.']);
    expect(ruleOf(h, 'Accepted 2026-12-07 (#12). Settled in review.')).toBe('process');
    expect(ruleOf(h, 'Workers restart.')).toBeNull();
  });

  it('rule 2: needs a date, a # number or a question number', () => {
    expect(ruleOf(hintsOf(['Accepted by everyone.']), 'Accepted by everyone.')).toBeNull();
  });

  it('rule 3: sets aside a short lead-in, and leaves its items as facts', () => {
    const h = hintsOf(['It has two parts:', '', '- A queue.', '- A pool.']);
    expect(ruleOf(h, 'It has two parts:')).toBe('lead-in');
    expect(ruleOf(h, '- A queue.')).toBeNull();
    const h2 = hintsOf(['The parts', '', '- A queue.']);
    expect(ruleOf(h2, 'The parts')).toBe('lead-in');
  });

  it('rule 4: sets aside a paragraph that is only bold text', () => {
    expect(ruleOf(hintsOf(['**Limits**', '', 'Three restarts.']), '**Limits**')).toBe(
      'bold-heading',
    );
  });

  it('rule 5: sets aside an image and an italic caption', () => {
    const h = hintsOf(['![The flow](flow.png)', '', '_The flow of a restart_']);
    expect(ruleOf(h, '![The flow](flow.png)')).toBe('image');
    expect(ruleOf(h, '_The flow of a restart_')).toBe('image');
  });

  it('rule 6: sets aside an example, and the items under a lead-in that opens one', () => {
    const h = hintsOf([
      'For example, a worker that crashes twice restarts twice.',
      '',
      'In this example the pool holds four workers and a queue',
      '',
      '- Worker one crashes.',
    ]);
    expect(ruleOf(h, 'For example, a worker that crashes twice restarts twice.')).toBe('example');
    expect(ruleOf(h, '- Worker one crashes.')).toBe('example');
  });

  it('rule 7: sets aside the items under a lead-in about future work', () => {
    const h = hintsOf(['Left for future work, in no particular order', '', '- A second queue.']);
    expect(ruleOf(h, '- A second queue.')).toBe('not-committed');
    expect(ruleOf(h, 'Left for future work, in no particular order')).toBeNull();
  });

  it('rule 8: sets aside a labelled aside and what hangs from it', () => {
    const h = hintsOf([
      '**Why:** a crash loop costs more than a restart.',
      '',
      '**Measured:** in three runs of the pool',
      '',
      '- Two crashes a day.',
    ]);
    expect(ruleOf(h, '**Why:** a crash loop costs more than a restart.')).toBe('labelled');
    expect(ruleOf(h, '- Two crashes a day.')).toBe('labelled');
  });

  it('reads no heading and no Rules: line as a block', () => {
    const h = hintsOf(['### 1. Restart', '', 'Workers restart.', '', 'Rules: `sup.restart`']);
    expect(h.map((x) => x.text)).toEqual(['Workers restart.']);
  });

  it('takes signal words from adr.hints, added to the defaults', () => {
    const body = ['Beispiel: a worker restarts twice.'];
    expect(ruleOf(hintsOf(body), body[0]!)).toBeNull();
    const words = { ...NO_HINT_WORDS, examples: ['Beispiel'] };
    expect(ruleOf(hintsOf(body, words), body[0]!)).toBe('example');
    expect(ruleOf(hintsOf(['For example, two.'], words), 'For example, two.')).toBe('example');
  });

  it('reads blocks only in decision, amendment and clarification units', () => {
    const lines = hintLines('None.\n\nNone.');
    const hints = factHints(lines, [{ start: 3, end: 3, kind: 'context' }], [1, 3]);
    expect(hints.size).toBe(0);
  });

  it('folds CRLF and expands tabs as the frozen reference does', () => {
    expect(hintLines('a\r\nb\rc')).toEqual(['a', 'b', 'c']);
    expect(hintLines('x\ty')).toEqual(['x   y']);
  });

  it('reads the unit kinds triage finds', () => {
    const md = '# ADR 0001: X\n\n## Decision\n\nNone.\n';
    expect(readAdr(md).units.map((u) => u.kind)).toEqual(['decision']);
  });
});

describe('adr.hints in archeion.json', () => {
  it('parses each list', () => {
    const c = parseConfig({ adr: { hints: { examples: ['Beispiel'], labels: ['Grund'] } } });
    expect(c.adr.hints).toEqual({ ...NO_HINT_WORDS, examples: ['Beispiel'], labels: ['Grund'] });
  });

  it('fails on an unknown list or a list that is not strings', () => {
    expect(() => parseConfig({ adr: { hints: { words: [] } } })).toThrow(
      'unknown field "adr.hints.words"',
    );
    expect(() => parseConfig({ adr: { hints: { empty: [1] } } })).toThrow(
      '"adr.hints.empty" must be an array of strings',
    );
    expect(() => parseConfig({ adr: { hints: [] } })).toThrow('"adr.hints" must be an object');
  });
});
