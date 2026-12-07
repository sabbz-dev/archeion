// Fact-block hints (ADR 0010): for each block in a decision, amendment or
// clarification unit, whether it's likely a fact and, when it isn't, which
// rule set it aside. A guide for the skill only: nothing in `check` reads it.
//
// The rules are ADR 0010 decision 2, ported line for line from the heuristic
// the 0.3.0 trials froze and tested, so the same lines give the same answers.
// Every rule takes blocks away; a block no rule fires on is a fact.

/** Signal words a repo adds through `adr.hints` in archeion.json, each list added to the defaults. */
export interface HintWords {
  /** Rule 1: what a block that says nothing holds, such as "None". */
  empty: string[];
  /** Rule 2: how a change was made, opening a unit's first block. */
  process: string[];
  /** Rule 6: how an example opens. */
  examples: string[];
  /** Rule 7: what a lead-in says about plans the ADR doesn't commit to. */
  notCommitted: string[];
  /** Rule 8: a bold label naming an aside, such as a reason or a finding. */
  labels: string[];
}

export const NO_HINT_WORDS: HintWords = {
  empty: [],
  process: [],
  examples: [],
  notCommitted: [],
  labels: [],
};

export const HINT_WORD_KEYS = ['empty', 'process', 'examples', 'notCommitted', 'labels'] as const;

/** The rule that set a block aside, by ADR 0010's numbering. */
export type HintRule =
  | 'empty'
  | 'process'
  | 'lead-in'
  | 'bold-heading'
  | 'image'
  | 'example'
  | 'not-committed'
  | 'labelled';

export interface BlockHint {
  line: number;
  fact: boolean;
  /** The first rule that set it aside; `null` for a likely fact. */
  rule: HintRule | null;
}

/** A unit as the hints read it: its first and last line and its kind. */
export interface HintUnit {
  start: number;
  end: number;
  kind: string;
}

// --- Signal words ------------------------------------------------------------------

const EMPTY = String.raw`none|n/a|tbd|-|—`;
const PROCESS_WORDS = 'accepted|proposed|grilled|decided|settled|agreed|approved|open point';
const EXAMPLE_OPEN = String.raw`examples?|for example|for instance|e\.g\.`;
const EXAMPLE_LEAD_MORE = 'in this example|in the example';
const NOT_COMMITTED =
  'future releases?|future work|in the future|nice to have|nice-to-have|not decided|out of scope';
const LABEL_WORDS =
  'why|reason|because|the problem|problem|measured|measurement|measurements|' +
  'findings?|open questions?( for this review)?|not decided( here)?|' +
  'alternatives?( not taken| considered)?|examples?';

const SHORT_LEAD_WORDS = 4;
const COLON_LEAD_WORDS = 6;
const BOLD_HEADING_WORDS = 10;

const LABELLED = new Set(['decision', 'amendment', 'clarification']);

/** A word character as Python's `re` reads one in text: a letter, a number or `_`. */
const W = String.raw`[\p{L}\p{N}_]`;
/** Whitespace as Python reads it (`str.isspace`), so the rules match the frozen reference. */
const S = String.raw`[\t\n\v\f\r\x1c-\x1f \x85\xa0  -     　]`;

const FENCE = new RegExp(`^${S}*(\`\`\`+|~~~+)`, 'u');
const LIST = new RegExp(String.raw`^(${S}*)([-*+]|\p{Nd}+[.)])${S}+`, 'u');
const HEAD = new RegExp(`^${S}{0,3}#{1,6}${S}`, 'u');
const TABLE = new RegExp(String.raw`^${S}*\|`, 'u');
const QUOTE = new RegExp(`^${S}*>`, 'u');
const MARK = new RegExp(
  String.raw`(?<!${W})\p{Nd}{4}-\p{Nd}{2}-\p{Nd}{2}(?!${W})|#\p{Nd}+|(?<!${W})Q\p{Nd}+`,
  'u',
);
const BOLD_ONLY = /^\*\*[^*]+\*\*[.:]?$/u;
const IMAGE = /^!\[/u;
const CAPTION = /^(?:_[^_]+_|\*[^*]+\*)$/u;
const LABEL = /^\*\*([^*]+?)\*\*/u;

const escape = (s: string): string => s.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`);
const withExtra = (base: string, extra: readonly string[]): string =>
  [base, ...extra.map((w) => escape(w.trim())).filter((w) => w !== '')].join('|');

interface Patterns {
  none: RegExp;
  process: RegExp;
  example: RegExp;
  exampleLead: RegExp;
  notCommitted: RegExp;
  labelWords: RegExp;
}

function patterns(words: HintWords): Patterns {
  const examples = withExtra(EXAMPLE_OPEN, words.examples);
  return {
    none: new RegExp(String.raw`^(?:${withExtra(EMPTY, words.empty)})\.?$`, 'iu'),
    process: new RegExp(`^(?:${withExtra(PROCESS_WORDS, words.process)})(?!${W})`, 'iu'),
    example: new RegExp(`^(?:${examples})(?!${W})`, 'iu'),
    exampleLead: new RegExp(`^(?:${examples}|${EXAMPLE_LEAD_MORE})(?!${W})`, 'iu'),
    notCommitted: new RegExp(
      `(?<!${W})(?:${withExtra(NOT_COMMITTED, words.notCommitted)})(?!${W})`,
      'iu',
    ),
    labelWords: new RegExp(`^(?:${withExtra(LABEL_WORDS, words.labels)})$`, 'iu'),
  };
}

// --- Lines and blocks ----------------------------------------------------------------

/** An ADR's lines as the hints read them: CR and CRLF folded, tabs as 4 columns. */
export function hintLines(text: string): string[] {
  return text
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .split('\n')
    .map((line) => {
      if (!line.includes('\t')) return line;
      let out = '';
      let col = 0;
      for (const ch of line) {
        const add = ch === '\t' ? ' '.repeat(4 - (col % 4)) : ch;
        col += ch === '\t' ? add.length : 1;
        out += add;
      }
      return out;
    });
}

type Kind = 'code' | 'table' | 'item' | 'quote' | 'para';

interface HBlock {
  line: number;
  kind: Kind;
  indent: number;
  text: string;
  plain: string;
  words: number;
  lead: HBlock | null;
  next: HBlock | null;
  firstInUnit: boolean;
}

const EDGES = new RegExp(`^${S}+|${S}+$`, 'gu');
const SPACES = new RegExp(`${S}+`, 'u');
/** Python's `str.strip()`. */
const strip = (s: string): string => s.replaceAll(EDGES, '');

function makeBlock(lines: readonly string[], line: number, stop: number): HBlock {
  const first = lines[line - 1]!;
  const indent = first.length - first.replace(/^ +/, '').length;
  const m = LIST.exec(first);
  const fence = FENCE.exec(first);
  let kind: Kind;
  let end: number;
  if (fence) {
    kind = 'code';
    const mark = fence[1]!.slice(0, 3);
    let j = line;
    while (j < stop && !strip(lines[j]!).startsWith(mark)) j++;
    end = Math.min(j + 1, stop);
  } else if (!m && TABLE.test(first)) {
    kind = 'table';
    let j = line;
    while (j < stop && TABLE.test(lines[j]!)) j++;
    end = j;
  } else {
    kind = m ? 'item' : QUOTE.test(first) ? 'quote' : 'para';
    let j = line;
    while (j < stop) {
      const s = lines[j]!;
      if (strip(s) === '' || HEAD.test(s) || LIST.test(s) || FENCE.test(s)) break;
      if (TABLE.test(s) && !TABLE.test(lines[j - 1]!)) break;
      j++;
    }
    end = j;
  }
  end = Math.max(end, line);
  const raw = lines.slice(line - 1, end);
  if (kind === 'item') raw[0] = first.slice(m![0].length);
  const text = strip(raw.map(strip).join(' '));
  const plain = strip(text.replaceAll(/[*_`]/g, ''));
  const words = plain.split(SPACES).filter((w) => w !== '').length;
  return { line, kind, indent, text, plain, words, lead: null, next: null, firstInUnit: false };
}

const listLike = (k: Kind): boolean => k === 'item' || k === 'code' || k === 'table';

/** Each block's next block and its lead (ADR 0010 decision 2). */
function link(bs: HBlock[]): void {
  bs.forEach((b, k) => {
    b.firstInUnit = k === 0;
    b.next = bs[k + 1] ?? null;
    for (let i = k - 1; i >= 0; i--) {
      const p = bs[i]!;
      if (listLike(b.kind) && b.indent > 0 && p.kind === 'item') {
        if (p.indent < b.indent) {
          b.lead = p;
          break;
        }
        continue;
      }
      if (b.kind === 'item' && p.kind === 'item') continue;
      if (listLike(b.kind) && listLike(p.kind)) continue;
      if (listLike(b.kind) && p.kind === 'para') b.lead = p;
      break;
    }
  });
}

// --- The rules (each true for "not a fact") --------------------------------------------

const introduces = (b: HBlock): boolean =>
  b.next !== null && listLike(b.next.kind) && b.next.lead === b;

function labelled(b: HBlock, p: Patterns): boolean {
  const m = LABEL.exec(b.text);
  if (!m) return false;
  const label = strip(strip(m[1]!).replace(/[:.]+$/, ''));
  return p.labelWords.test(label);
}

const RULES: [HintRule, (b: HBlock, p: Patterns) => boolean][] = [
  ['empty', (b, p) => p.none.test(b.plain)],
  ['process', (b, p) => b.firstInUnit && p.process.test(b.plain) && MARK.test(b.text)],
  [
    'lead-in',
    (b) =>
      b.kind === 'para' &&
      ((b.plain.endsWith(':') && b.words <= COLON_LEAD_WORDS) ||
        (b.words <= SHORT_LEAD_WORDS && introduces(b))),
  ],
  [
    'bold-heading',
    (b) => b.kind === 'para' && b.words <= BOLD_HEADING_WORDS && BOLD_ONLY.test(b.text),
  ],
  ['image', (b) => IMAGE.test(b.text) || (b.kind === 'para' && CAPTION.test(b.text))],
  [
    'example',
    (b, p) => p.example.test(b.plain) || (b.lead !== null && p.exampleLead.test(b.lead.plain)),
  ],
  ['not-committed', (b, p) => b.lead !== null && p.notCommitted.test(b.lead.plain)],
  ['labelled', (b, p) => labelled(b, p) || (b.lead !== null && labelled(b.lead, p))],
];

/**
 * The hint for each block of the decision, amendment and clarification units:
 * `lines` from {@link hintLines}, `blockLines` the first line of each block.
 * A block line that's blank, out of range or in no such unit gets no hint;
 * where units overlap, the later unit's reading wins.
 */
export function factHints(
  lines: readonly string[],
  units: readonly HintUnit[],
  blockLines: readonly number[],
  words: HintWords = NO_HINT_WORDS,
): Map<number, BlockHint> {
  const p = patterns(words);
  const n = lines.length;
  const out = new Map<number, BlockHint>();
  const sorted = units.toSorted((a, b) => a.start - b.start || a.end - b.end);
  for (const u of sorted) {
    if (!LABELLED.has(u.kind)) continue;
    const end = Math.min(u.end, n);
    const inside = [...new Set(blockLines)]
      .filter((x) => u.start <= x && x <= end && x >= 1 && x <= n && strip(lines[x - 1]!) !== '')
      .toSorted((a, b) => a - b);
    const bs = inside.map((ln, k) =>
      makeBlock(lines, ln, k + 1 < inside.length ? inside[k + 1]! - 1 : end),
    );
    link(bs);
    for (const b of bs) {
      const hit = RULES.find(([, fires]) => fires(b, p));
      out.set(b.line, { line: b.line, fact: hit === undefined, rule: hit?.[0] ?? null });
    }
  }
  return out;
}
