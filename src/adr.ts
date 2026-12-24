// Reading ADRs (ADR 0009): a block scanner for the subset of Markdown ADRs use,
// and what Archeion reads from an ADR on top of it: sections and their kinds,
// decision units, inline notes, `Rules:` lines, the status and change markers.
// Nothing here knows about one particular repo: extra section names come from
// the `adr` key in archeion.json.
import type { HintWords } from './hints.ts';

// --- Headings and anchors -------------------------------------------------------

/** Heading text as shown: inline code, links, emphasis and HTML comments reduced to their text. */
export function headingText(raw: string): string {
  return raw
    .replace(/<!--.*?-->/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*)(.*?)\1/g, '$2')
    .trim();
}

/**
 * GitHub's heading anchor: lower case, punctuation removed (letters, digits,
 * spaces, `-` and `_` kept), each space a `-`. Repeats get `-1`, `-2`, … in
 * readAnchors.
 */
export function slug(text: string): string {
  return headingText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/ /g, '-');
}

const FENCE = /^\s*(```+|~~~+)/;
const ATX = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
export const RULES_LINE = /^\s*Rules:(.*)$/;

/** Each line of a Markdown file with its number (from 1) and whether it's inside a code fence. */
interface Line {
  n: number;
  text: string;
  fenced: boolean;
}

function linesOf(md: string): Line[] {
  let fence: string | undefined;
  return md.split(/\r?\n/).map((text, i) => {
    const f = FENCE.exec(text);
    if (f) {
      if (fence === undefined) fence = f[1]!.slice(0, 3);
      else if (f[1]!.startsWith(fence)) fence = undefined;
      return { n: i + 1, text, fenced: true };
    }
    return { n: i + 1, text, fenced: fence !== undefined };
  });
}

/** Anchor → heading text, for every heading outside code fences. */
export function readAnchors(md: string): Map<string, string> {
  const out = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const { text, fenced } of linesOf(md)) {
    if (fenced) continue;
    const h = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(text);
    if (!h) continue;
    const base = slug(h[1]!);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.set(n === 0 ? base : `${base}-${n}`, headingText(h[1]!));
  }
  return out;
}

/** The ids on an ADR's `Rules:` lines: backticked, comma-separated, outside fences. */
export function readRulesLines(md: string): string[] {
  const ids: string[] = [];
  for (const { text, fenced } of linesOf(md)) {
    if (fenced) continue;
    const m = RULES_LINE.exec(text);
    if (m) ids.push(...idsOn(m[1]!));
  }
  return ids;
}

const idsOn = (rest: string): string[] => [...rest.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

// --- Blocks ---------------------------------------------------------------------

export type BlockKind =
  | 'heading'
  | 'paragraph'
  | 'item'
  | 'table'
  | 'code'
  | 'quote'
  | 'front-matter'
  | 'break'
  | 'unparsed';

/** A block: its kind, its first and last line (from 1), and how deep in lists it sits. */
export interface Block {
  kind: BlockKind;
  from: number;
  to: number;
  /** 0 at the top level, 1 inside a list item, and so on. */
  depth: number;
  /** The first line's text, without its indent (and, for an item, without its marker). */
  text: string;
  /** A heading's level. */
  level?: number;
  /** An item's number, when it's a numbered item. */
  number?: number;
  /** For an unparsed block: what it is. */
  what?: string;
}

const indentOf = (s: string): number => /^ */.exec(s)![0].length;
const blank = (s: string): boolean => s.trim() === '';
const ITEM = /^( *)([-*+]|(\d+)[.)])( +)(.*)$/;
const SETEXT = /^ {0,3}(=+|-+)\s*$/;
const BREAK = /^ {0,3}([-*_])( *\1){2,}\s*$/;
const HTML = /^ {0,3}<(\/?[A-Za-z][\w-]*[\s/>]|!--)/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;

/**
 * The blocks of a Markdown file, for the subset ADRs use: ATX headings, fenced
 * and indented code, list items nested by indentation, paragraphs, tables,
 * blockquotes, thematic breaks and front matter. Setext headings and HTML
 * blocks are `unparsed`, so whoever reads the result can see what wasn't read.
 */
export function readBlocks(md: string): Block[] {
  const lines = md.split(/\r?\n/);
  const out: Block[] = [];
  /** The content indent of each open list item, innermost last. */
  const items: number[] = [];
  let i = 0;

  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      out.push({ kind: 'front-matter', from: 1, to: end + 1, depth: 0, text: '---' });
      i = end + 1;
    }
  }

  while (i < lines.length) {
    const line = lines[i]!;
    if (blank(line)) {
      i++;
      continue;
    }
    const indent = indentOf(line);
    while (items.length > 0 && indent < items.at(-1)!) items.pop();
    const depth = items.length;
    const base = items.at(-1) ?? 0;
    const rel = line.slice(Math.min(base, indent));
    const start = i;
    const push = (kind: BlockKind, to: number, extra: Partial<Block> = {}) =>
      out.push({ kind, from: start + 1, to: to + 1, depth, text: rel.trim(), ...extra });

    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1]!.slice(0, 3);
      let j = i + 1;
      while (j < lines.length && !lines[j]!.trimStart().startsWith(mark)) j++;
      push('code', Math.min(j, lines.length - 1));
      i = j + 1;
      continue;
    }
    if (indent - base >= 4) {
      let j = i;
      while (j + 1 < lines.length && (indentOf(lines[j + 1]!) - base >= 4 || blank(lines[j + 1]!)))
        j++;
      while (blank(lines[j]!)) j--;
      push('code', j);
      i = j + 1;
      continue;
    }
    const h = ATX.exec(rel);
    if (h) {
      items.length = 0;
      out.push({
        kind: 'heading',
        from: i + 1,
        to: i + 1,
        depth: 0,
        level: h[1]!.length,
        text: h[2]!,
      });
      i++;
      continue;
    }
    if (BREAK.exec(rel) && !ITEM.exec(rel)) {
      push('break', i);
      i++;
      continue;
    }
    if (HTML.exec(rel)) {
      let j = i;
      while (j + 1 < lines.length && !blank(lines[j + 1]!)) j++;
      push('unparsed', j, { what: 'html' });
      i = j + 1;
      continue;
    }
    if (/^ {0,3}>/.test(rel)) {
      let j = i;
      while (j + 1 < lines.length && /^\s*>/.test(lines[j + 1]!)) j++;
      push('quote', j);
      i = j + 1;
      continue;
    }
    if (rel.includes('|') && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]!)) {
      let j = i + 1;
      while (j + 1 < lines.length && lines[j + 1]!.includes('|') && !blank(lines[j + 1]!)) j++;
      push('table', j);
      i = j + 1;
      continue;
    }
    const item = ITEM.exec(line.slice(Math.min(base, indent)));
    if (item) {
      const content = Math.min(base, indent) + item[1]!.length + item[2]!.length + item[4]!.length;
      const num = item[3] === undefined ? {} : { number: Number(item[3]) };
      // The item's own first paragraph: up to a blank line, a nested block or another item.
      let j = i;
      while (j + 1 < lines.length && continues(lines[j + 1]!, content)) j++;
      out.push({ kind: 'item', from: i + 1, to: j + 1, depth, text: item[5]!, ...num });
      items.push(content);
      i = j + 1;
      continue;
    }
    // A paragraph, or a setext heading when its next line underlines it.
    let j = i;
    while (j + 1 < lines.length && continues(lines[j + 1]!, base)) {
      if (SETEXT.test(lines[j + 1]!)) break;
      j++;
    }
    if (j + 1 < lines.length && SETEXT.test(lines[j + 1]!) && !blank(lines[j]!)) {
      push('unparsed', j + 1, { what: 'setext heading' });
      i = j + 2;
      continue;
    }
    push('paragraph', j);
    i = j + 1;
  }
  return out;
}

/** Whether a line carries on the paragraph above it, inside content indented by `base`. */
function continues(next: string, base: number): boolean {
  if (blank(next)) return false;
  const rel = next.slice(Math.min(base, indentOf(next)));
  if (indentOf(next) < base && ITEM.test(next)) return false;
  return !(
    ITEM.test(rel) ||
    ATX.test(rel) ||
    FENCE.test(rel) ||
    HTML.test(rel) ||
    /^ {0,3}>/.test(rel) ||
    (BREAK.test(rel) && !SETEXT.test(rel))
  );
}

// --- What an ADR says -------------------------------------------------------------

/** Extra names from the `adr` key in archeion.json, each added to the defaults. */
export interface AdrNames {
  /** File patterns, relative to the ADR folder: `<n>` is the number, `*` any name without a slash. */
  files: string[];
  decision: string[];
  alternatives: string[];
  notUnits: string[];
  /** Signal words for the fact-block hints, each list added to the defaults (ADR 0010, amended 2026-12-07). */
  hints?: HintWords;
}

export const NO_NAMES: AdrNames = { files: [], decision: [], alternatives: [], notUnits: [] };

// --- ADR files and numbers (ADR 0003, amended 2026-12-02) -----------------------

const BUILT_IN_FILES = [/^(\d+)-[^/]+\.md$/, /^adr-(\d+)-[^/]+\.md$/i, /^(\d+)-[^/]+\/README\.md$/];

/** A pattern from `adr.files` as a regular expression with the number as its one group. */
function filePattern(p: string): RegExp {
  const parts = p.split('<n>').map((s) =>
    s
      .split('*')
      .map((x) => x.replaceAll(/[.+?^${}()|[\]\\]/g, String.raw`\$&`))
      .join('[^/]*'),
  );
  return new RegExp(`^${parts.join(String.raw`(\d+)`)}$`);
}

/**
 * The name an ADR ref can give its file (amended 2026-12-04): the path without
 * `.md`, or the folder of a `<n>-<name>/README.md`.
 */
export const adrStem = (path: string): string => path.replace(/\/README\.md$|\.md$/, '');

/**
 * The number of an ADR file, from its path relative to the ADR folder, or
 * `undefined` when the path isn't an ADR. The number keeps its zeros. A
 * template, a file whose name after the number is `template` in any case, isn't
 * an ADR (amended 2026-12-04).
 */
export function adrFileNumber(path: string, patterns: readonly string[] = []): string | undefined {
  for (const re of [...BUILT_IN_FILES, ...patterns.map(filePattern)]) {
    const m = re.exec(path);
    if (m?.[1] === undefined) continue;
    const stem = adrStem(path);
    const rest = stem.slice(stem.indexOf(m[1]) + m[1].length);
    return /^[-_. ]*template$/i.test(rest) ? undefined : m[1];
  }
  return undefined;
}

/** ADR numbers compare as numbers: `20`, `020` and `0020` are the same ADR. */
export const sameAdr = (a: string, b: string): boolean => Number(a) === Number(b);

/** One spelling for an ADR number, four digits or more, where refs that write it differently must meet. */
export const adrKey = (n: string): string => String(Number(n)).padStart(4, '0');

/** What an ADR ref names: a number, and the file's name when the ref gives it. */
export interface AdrTarget {
  number: string;
  file?: string;
}

/** Whether a ref names an ADR: by its file's name when it gives one, else by number, whatever the zeros. */
export const namesAdr = (ref: AdrTarget, adr: { number: string; file: string }): boolean =>
  ref.file === undefined ? sameAdr(ref.number, adr.number) : ref.file === adrStem(adr.file);

/** Every ADR a ref names: one, none, or several when a bare number is shared. */
export function adrsNamed<T extends { number: string; file: string }>(
  adrs: ReadonlyMap<string, T>,
  ref: AdrTarget,
): T[] {
  return [...adrs.values()].filter((a) => namesAdr(ref, a));
}

export type SectionKind = 'context' | 'decision' | 'consequences' | 'alternatives' | 'other';

export interface Section {
  line: number;
  heading: string;
  anchor: string;
  kind: SectionKind;
}

export type UnitKind = 'decision' | 'amendment' | 'clarification';

export interface Unit {
  line: number;
  /** The last line of the unit. */
  end: number;
  kind: UnitKind;
  number: number | null;
  heading: string | null;
  anchor: string | null;
  /** Every id on the unit's own `Rules:` lines, bears-on lines included. */
  rules: string[];
  /** The ids on lines marked `Rules: (bears on)`. */
  bearsOn: string[];
  notes: { line: number; date: string }[];
  /** How check names a unit with no `Rules:` line. */
  name: string;
}

export interface Status {
  form: 'bullet' | 'line' | 'section' | 'front matter';
  value: string;
  line: number;
}

export type MarkerKind = 'amends' | 'amended-by' | 'superseded-by' | 'changelog';

export interface Marker {
  line: number;
  kind: MarkerKind;
  date: string | null;
}

export interface AdrReading {
  sections: Section[];
  units: Unit[];
  status: Status | undefined;
  markers: Marker[];
  unparsed: { from: number; to: number; what: string }[];
}

const startsWithAny = (text: string, names: readonly string[]): boolean =>
  names.some((n) => text.toLowerCase().startsWith(n.toLowerCase()));

const ALTERNATIVES = [
  'alternative',
  'options',
  'considered options',
  'pros and cons of the options',
  'rejected',
  'solution space',
  'not taken',
];
const NOT_UNITS =
  /^(consequences|positive consequences|negative consequences|confirmation|pros and cons|pros|cons)\b/i;

function sectionKind(text: string, names: AdrNames): SectionKind {
  if (/^decision drivers\b/i.test(text)) return 'other';
  if (
    /^decisions?\b/i.test(text) ||
    /^(?:detailed )?design$/i.test(text) ||
    startsWithAny(text, names.decision)
  )
    return 'decision';
  if (/^context\b/i.test(text)) return 'context';
  if (/^consequences\b/i.test(text)) return 'consequences';
  if (startsWithAny(text, ALTERNATIVES) || startsWithAny(text, names.alternatives))
    return 'alternatives';
  return 'other';
}

const ISO = /\d{4}-\d{2}-\d{2}/;
/** `01.10.2025` → `2025-10-01`; an ISO date as it is. */
function isoDate(s: string): string | null {
  const iso = ISO.exec(s);
  if (iso) return iso[0];
  const dmy = /(\d{2})\.(\d{2})\.(\d{4})/.exec(s);
  return dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : null;
}

/** An inline note's date: `(amended DATE`, a paragraph opening `Amended DATE`, or `Update from DATE` / `UPDATE DATE`. */
function noteDate(text: string, isHeading: boolean): string | null {
  const paren = /\((?:amended|clarified)\s+(\d{4}-\d{2}-\d{2})/i.exec(text);
  if (paren) return paren[1]!;
  if (isHeading && !/^#+\s+update\b/i.test(text.trim())) return null;
  const lead =
    /^\s*(?:#+\s+)?[*_]*(?:(?:amended|clarified)\s+(\d{4}-\d{2}-\d{2})|update(?:\s+from)?\s+(\S+))/i.exec(
      text,
    );
  if (!lead) return null;
  return lead[1] ?? isoDate(lead[2] ?? '');
}

/** The words that open a dated update heading or note (ADR 0009, amended 2026-12-06). */
const UPDATE_WORD =
  /^[*_]*(?:update[sd]?|refinement|amendment|addendum|revision|follow-?up|note|clarification)\b/i;
/** A heading that opens with an update word and holds a date: `Update 2026-04-29`, `Refinement 2 (2026-06-22)`. */
const isUpdateHeading = (text: string): boolean => UPDATE_WORD.test(text) && isoDate(text) !== null;
const isAmendmentHeading = (text: string): boolean => /amended|clarified/i.test(text);
/** Whether a heading opens a unit of its own wherever it is: it says amended or clarified, or it is a dated update. */
const isChangeHeading = (text: string): boolean =>
  isAmendmentHeading(text) || isUpdateHeading(text);
/** An amendment, unless the heading or note says clarified, or opens with Note or Clarification. */
const changeKind = (text: string): UnitKind =>
  /amended/i.test(text)
    ? 'amendment'
    : /clarified|^[*_>\s]*(?:note|clarification)\b/i.test(text)
      ? 'clarification'
      : 'amendment';
/**
 * A dated note outside every unit: a paragraph, item or blockquote that opens with an
 * update word, `Amended` or `Clarified`, then a date, as in `Note (2025-11-15): …`.
 */
const NOTE_LEAD =
  /^[>\s]*[*_]*((?:update[sd]?|refinement|amendment|addendum|revision|follow-?up|note|clarification|amended|clarified)\b[*_]*(?:\s+(?:from|on))?[\s:]*[([]?\s*(?:\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})\s*[)\]]?)/i;
const stripEmoji = (s: string): string => s.replace(/[\p{Extended_Pictographic}️‍]/gu, '').trim();

/**
 * Everything Archeion reads from one ADR (ADR 0009 and its amendments):
 * - **sections:** each `##` heading and its kind;
 * - **units:** under the decision section, the numbered `###` headings, otherwise
 *   the numbered items with a bold lead directly under it, otherwise the other
 *   `###` headings that are units, otherwise the whole section; plus every heading that says
 *   amended or clarified, except a numbered decision heading, which keeps its
 *   number and gets an inline note;
 * - **`Rules:` lines,** each belonging to the innermost unit around it;
 * - **inline notes, the status and change markers,** and the blocks the
 *   scanner couldn't place.
 */
export function readAdr(md: string, names: AdrNames = NO_NAMES): AdrReading {
  const lines = linesOf(md);
  const blocks = readBlocks(md);
  const headings = blocks.filter((b) => b.kind === 'heading');
  const last = lines.length;

  const headingEnd = (h: Block): number => {
    const next = headings.find((o) => o.from > h.from && o.level! <= h.level!);
    return next ? next.from - 1 : last;
  };

  const sections: Section[] = headings
    .filter((h) => h.level === 2)
    .map((h) => {
      const heading = headingText(h.text);
      return { line: h.from, heading, anchor: slug(h.text), kind: sectionKind(heading, names) };
    });

  const units: Unit[] = [];
  const unit = (u: Omit<Unit, 'rules' | 'bearsOn' | 'notes'>) =>
    units.push({ ...u, rules: [], bearsOn: [], notes: [] });

  // The decision units of each decision section.
  const decisionHeadings = new Set<number>();
  for (const s of sections.filter((x) => x.kind === 'decision')) {
    const sh = headings.find((h) => h.from === s.line)!;
    const end = headingEnd(sh);
    const inside = headings.filter((h) => h.from > s.line && h.from <= end && h.level === 3);
    const candidates = inside.filter((h) => {
      const t = headingText(h.text);
      return (
        !NOT_UNITS.test(t) &&
        !startsWithAny(t, names.notUnits) &&
        !startsWithAny(t, ALTERNATIVES) &&
        !startsWithAny(t, names.alternatives) &&
        !isUpdateHeading(t)
      );
    });
    const numbered = candidates.filter((h) => /^\d+\.\s/.test(headingText(h.text)));
    const items = blocks.filter(
      (b) =>
        b.kind === 'item' &&
        b.depth === 0 &&
        b.number !== undefined &&
        b.text.startsWith('**') &&
        b.from > s.line &&
        b.from <= end &&
        // Directly under the section: items inside a `###` belong to that heading's unit.
        !inside.some((h) => h.from < b.from) &&
        !/^\s/.test(lines[b.from - 1]!.text),
    );
    const others = candidates.filter((h) => !isAmendmentHeading(headingText(h.text)));
    // Text of the section's own before its first sub-heading.
    const firstSub = headings.find((h) => h.from > s.line && h.from <= end)?.from ?? end + 1;
    const hasLead = blocks.some(
      (b) => b.kind !== 'heading' && b.from > s.line && b.from < firstSub,
    );
    const sectionUnit = (to: number) =>
      unit({
        line: s.line,
        end: to,
        kind: 'decision',
        number: null,
        heading: s.heading,
        anchor: s.anchor,
        name: `section "${s.heading}"`,
      });
    // Headings are the units: the lead text before them is one more (ADR 0009, amended 2026-12-02).
    if ((numbered.length > 0 || (items.length === 0 && others.length > 0)) && hasLead)
      sectionUnit(firstSub - 1);
    if (numbered.length > 0)
      for (const h of numbered) {
        const heading = headingText(h.text);
        decisionHeadings.add(h.from);
        unit({
          line: h.from,
          end: headingEnd(h),
          kind: 'decision',
          number: Number(/^(\d+)\./.exec(heading)![1]),
          heading,
          anchor: slug(h.text),
          name: `decision ${/^(\d+)\./.exec(heading)![1]}`,
        });
      }
    else if (items.length > 0)
      items.forEach((b, k) => {
        const nextItem = items[k + 1]?.from ?? Infinity;
        const nextHeading = headings.find((h) => h.from > b.from)?.from ?? Infinity;
        unit({
          line: b.from,
          end: Math.min(nextItem, nextHeading, end + 1) - 1,
          kind: 'decision',
          number: b.number!,
          heading: null,
          anchor: null,
          name: `decision ${b.number}`,
        });
      });
    else if (others.length > 0)
      for (const h of others) {
        const heading = headingText(h.text);
        decisionHeadings.add(h.from);
        unit({
          line: h.from,
          end: headingEnd(h),
          kind: 'decision',
          number: null,
          heading,
          anchor: slug(h.text),
          name: `section "${heading}"`,
        });
      }
    // A section that is only amendment headings has no decision of its own.
    else if (hasLead) sectionUnit(end);
  }
  // Amendments and clarifications, wherever they are.
  const headingUnit = (h: Block, kind: UnitKind, end: number) => {
    const heading = headingText(h.text);
    unit({
      line: h.from,
      end,
      kind,
      number: null,
      heading,
      anchor: slug(h.text),
      name: `${kind} "${heading}"`,
    });
  };
  for (const h of headings) {
    const heading = headingText(h.text);
    if (decisionHeadings.has(h.from) || !isChangeHeading(heading)) continue;
    const kind = changeKind(heading);
    if (!isUpdateHeading(heading) || isAmendmentHeading(heading)) {
      headingUnit(h, kind, headingEnd(h));
      continue;
    }
    // A dated update heading reads like a decision section: its sub-headings one level
    // down are units of their own, and so is its text before them (amended 2026-12-06).
    const end = headingEnd(h);
    const subs = headings.filter((o) => o.from > h.from && o.from <= end);
    const children = subs.filter((o) => {
      const t = headingText(o.text);
      return (
        o.level === h.level! + 1 &&
        !isChangeHeading(t) &&
        !NOT_UNITS.test(t) &&
        !startsWithAny(t, names.notUnits) &&
        !startsWithAny(t, ALTERNATIVES) &&
        !startsWithAny(t, names.alternatives)
      );
    });
    const firstSub = subs[0]?.from ?? end + 1;
    const hasLead = blocks.some(
      (b) => b.kind !== 'heading' && b.from > h.from && b.from < firstSub,
    );
    if (children.length === 0) headingUnit(h, kind, end);
    else {
      if (hasLead) headingUnit(h, kind, firstSub - 1);
      for (const c of children) {
        headingUnit(c, kind, headingEnd(c));
      }
    }
  }
  // A dated note outside every unit is a unit of its own; inside one, it is that unit's inline
  // note. The status and the changelog are read as the status and change markers instead.
  const markers = readMarkers(lines, blocks, sections);
  const statusOrLog = (n: number): boolean =>
    markers.some((m) => m.line === n) ||
    /^(?:status|changelog)\b/i.test(sections.findLast((s) => s.line <= n)?.heading ?? '');
  for (const b of blocks) {
    if (b.kind !== 'paragraph' && b.kind !== 'item' && b.kind !== 'quote') continue;
    if (units.some((u) => u.line <= b.from && b.from <= u.end) || statusOrLog(b.from)) continue;
    const lead = NOTE_LEAD.exec(b.text)?.[1];
    if (!lead) continue;
    // An item holds the blocks nested in it; a paragraph or a blockquote is its own lines.
    const next =
      b.kind === 'item'
        ? blocks.find((o) => o.from > b.to && (o.kind === 'heading' || o.depth <= b.depth))
        : undefined;
    let to = b.kind === 'item' ? (next ? next.from - 1 : last) : b.to;
    while (to > b.to && blank(lines[to - 1]!.text)) to--;
    // A date with nothing after it is a metadata line (`Updated: 2024-01-01`), not a note.
    const rest = b.text.slice(b.text.indexOf(lead) + lead.length);
    if (to === b.from && !/[\p{L}\p{N}]/u.test(rest)) continue;
    // The note's `Rules:` lines follow it, after blank lines.
    for (let n = to + 1; n <= last; n++) {
      const l = lines[n - 1]!;
      if (blank(l.text) && !l.fenced) continue;
      if (!l.fenced && RULES_LINE.test(l.text)) to = n;
      else break;
    }
    const kind = changeKind(lead);
    const label = lead
      .replaceAll(/[*_]/g, '')
      .replace(/^[>\s]+/, '')
      .trim();
    unit({
      line: b.from,
      end: to,
      kind,
      number: null,
      heading: null,
      anchor: null,
      name: `${kind} "${label}"`,
    });
  }
  units.sort((a, b) => a.line - b.line);

  // Rules: lines and inline notes go to the innermost unit around them.
  const innermost = (n: number): Unit | undefined =>
    units.findLast((u) => u.line <= n && n <= u.end);
  for (const { n, text, fenced } of lines) {
    if (fenced) continue;
    const u = innermost(n);
    if (!u) continue;
    const r = RULES_LINE.exec(text);
    if (r) {
      const ids = idsOn(r[1]!);
      u.rules.push(...ids);
      if (/^\s*\(bears on\)/i.test(r[1]!)) u.bearsOn.push(...ids);
      continue;
    }
    const isHeading = /^ {0,3}#{1,6}\s/.test(text);
    if (isHeading && n === u.line && !decisionHeadings.has(n)) continue;
    const date = noteDate(text, isHeading);
    if (date) u.notes.push({ line: n, date });
  }

  return {
    sections,
    units,
    status: readStatus(lines, blocks, sections),
    markers,
    unparsed: blocks
      .filter((b) => b.kind === 'unparsed')
      .map((b) => ({ from: b.from, to: b.to, what: b.what! })),
  };
}

const sectionEnd = (sections: Section[], s: Section, last: number): number =>
  (sections.find((o) => o.line > s.line)?.line ?? last + 1) - 1;

function readStatus(lines: Line[], blocks: Block[], sections: Section[]): Status | undefined {
  const fm = blocks.find((b) => b.kind === 'front-matter');
  if (fm)
    for (const { n, text } of lines.slice(fm.from, fm.to - 1)) {
      const m = /^status:\s*(.*)$/i.exec(text);
      if (m)
        return {
          form: 'front matter',
          value: stripEmoji(m[1]!.replace(/^["']|["']$/g, '')),
          line: n,
        };
    }
  const sec = sections.find((s) => /^status$/i.test(s.heading));
  if (sec) {
    const end = sectionEnd(sections, sec, lines.length);
    const first = lines.slice(sec.line, end).find((l) => !blank(l.text));
    if (first)
      return { form: 'section', value: stripEmoji(first.text.replace(/[*_]/g, '')), line: first.n };
  }
  for (const { n, text, fenced } of lines) {
    if (fenced) continue;
    const bullet = /^\s*[-*]\s+(?:\*\*)?status:?(?:\*\*)?:?\s*(.+)$/i.exec(text);
    if (bullet) return { form: 'bullet', value: stripEmoji(bullet[1]!), line: n };
    const line = /^(?:\*\*)?status:?(?:\*\*)?:\s*(.+)$/i.exec(text);
    if (line) return { form: 'line', value: stripEmoji(line[1]!), line: n };
  }
  return undefined;
}

function readMarkers(lines: Line[], blocks: Block[], sections: Section[]): Marker[] {
  const out: Marker[] = [];
  const firstSection = sections[0]?.line ?? lines.length + 1;
  const status = sections.find((s) => /^status$/i.test(s.heading));
  const inStatus = (n: number) =>
    n < firstSection ||
    (status !== undefined && n > status.line && n <= sectionEnd(sections, status, lines.length));
  for (const { n, text, fenced } of lines) {
    if (fenced || !inStatus(n) || !text.includes('](')) continue;
    const m = /\b(amends|amended by|superseded by)\b/i.exec(text);
    if (!m) continue;
    const word = m[1]!.toLowerCase();
    const kind: MarkerKind =
      word === 'amends' ? 'amends' : word === 'amended by' ? 'amended-by' : 'superseded-by';
    out.push({ line: n, kind, date: null });
  }
  // A `## Changelog` section's items, and the items after a `Changelog:` line.
  const changelog = sections.find((s) => /^changelog\b/i.test(s.heading));
  const ranges: [number, number][] = [];
  if (changelog) ranges.push([changelog.line, sectionEnd(sections, changelog, lines.length)]);
  for (const { n, text, fenced } of lines)
    if (!fenced && /^\s*[*_]*changelog[*_]*:[*_]*\s*$/i.test(text)) {
      const after = blocks.find((b) => b.from > n);
      if (after?.kind === 'item') {
        let to = after.to;
        for (const next of blocks.filter((x) => x.from > after.from))
          if (next.kind === 'item' && next.from === to + 1) to = next.to;
          else break;
        ranges.push([n, to]);
      }
    }
  for (const [from, to] of ranges)
    for (const b of blocks)
      if (b.kind === 'item' && b.depth === 0 && b.from > from && b.from <= to)
        out.push({ line: b.from, kind: 'changelog', date: isoDate(b.text) });
  return out.toSorted((a, b) => a.line - b.line);
}

const ruled = (u: Unit): boolean => u.rules.length > 0;

/** The names of the units with no `Rules:` line of their own, amendments first, as `archeion check` names them. */
export function unruledOf(units: readonly Unit[]): string[] {
  return [
    ...units.filter((u) => u.kind !== 'decision' && !ruled(u)),
    ...units.filter((u) => u.kind === 'decision' && !ruled(u)),
  ].map((u) => u.name);
}

/** The decisions and amendments in an ADR that have no `Rules:` line of their own. */
export function unruledSections(md: string, names: AdrNames = NO_NAMES): string[] {
  return unruledOf(readAdr(md, names).units);
}

// --- What an ADR change did (ADR 0009, decision 5) ------------------------------

/** What a change did to a unit, or to a part of the ADR outside the units. */
export type ChangeKind = 'cosmetic' | 'reworded' | 'changed' | 'added' | 'removed' | 'status';

export interface UnitChange {
  /** The unit's key on each side: its anchor, or `item: <bold lead>` for an item unit. */
  before: string | null;
  after: string | null;
  kind: ChangeKind;
  /** How check names the unit, from the side it is on now (the base side once removed). */
  name: string;
  /** The ids on the unit's `Rules:` lines at the base and now. */
  rulesBefore: string[];
  rulesAfter: string[];
  /** A `cosmetic` change that touches an acceptance line (ADR 0012, decision 5). */
  acceptance?: true;
}

export interface OutsideChange {
  /** `status`, `date`, `preamble`, or `section <heading>`. */
  what: string;
  kind: ChangeKind;
  /** A `cosmetic` change that touches an acceptance line (ADR 0012, decision 5). */
  acceptance?: true;
}

export interface AdrChanges {
  units: UnitChange[];
  outside: OutsideChange[];
}

const ACCEPTANCE =
  /^(?:proposed \d{4}-\d{2}-\d{2}, waiting for review\.|accepted \d{4}-\d{2}-\d{2} \(#\d+\)\.)\s*/i;
const DATE_LINE = /^\s*(?:[-*]\s+)?[*_]*date[*_]*\s*:/i;
const ENDING = /\b(superseded|rejected|deprecated)\b/i;

/** The values in a text: its backticked spans and its numbers, in order (decision 5). */
function valuesOf(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    // List and heading numbers order the text; they are not values.
    const body = line.replace(/^\s*(?:#+\s+)?(?:\d+[.)]\s+)?/, '').replaceAll(/\]\([^)]*\)/g, ']');
    const rest = body.replace(/`[^`]*`/g, (span) => {
      out.push(span);
      return ' ';
    });
    for (const m of rest.matchAll(/\d+(?:[.,:]\d+)*/g)) out.push(m[0]);
  }
  return out;
}

/** The words of a text, ignoring case, punctuation, spacing and link targets. */
const wordsOf = (text: string): string =>
  text
    .replaceAll(/\]\([^)]*\)/g, ']')
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}`\s]/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();

/** A part's text less its `Rules:` lines and acceptance lines, which are cosmetic. */
const clean = (t: string): string =>
  t
    .split('\n')
    .filter((l) => !RULES_LINE.test(l))
    .map((l) => l.replace(ACCEPTANCE, ''))
    .join('\n');

/** The acceptance lines of a text, as `clean` finds them. */
const acceptanceLines = (t: string): string =>
  t
    .split('\n')
    .map((l) => ACCEPTANCE.exec(l)?.[0].trim())
    .filter((l) => l !== undefined)
    .join('\n');

/** `{ acceptance: true }` for a cosmetic change whose acceptance lines differ, else nothing. */
const acceptanceMark = (kind: ChangeKind, before: string, after: string): { acceptance?: true } =>
  kind === 'cosmetic' && acceptanceLines(before) !== acceptanceLines(after)
    ? { acceptance: true }
    : {};

/** The kind of a change between two texts of one part, or `undefined` when they are the same. */
function kindOf(before: string, after: string): ChangeKind | undefined {
  if (before === after) return undefined;
  const a = clean(before);
  const b = clean(after);
  const va = valuesOf(a);
  const vb = valuesOf(b);
  if (va.length !== vb.length || va.some((v, i) => v !== vb[i])) return 'changed';
  return wordsOf(a) === wordsOf(b) ? 'cosmetic' : 'reworded';
}

/** A unit with its own text, and the line of the ADR each line of that text is. */
export interface UnitText {
  unit: Unit;
  text: string;
  lines: number[];
}

interface Side {
  reading: AdrReading;
  lines: string[];
  /** Each unit's key and its own text: its lines, less the units nested in it. */
  units: Map<string, UnitText>;
  outside: Map<string, string>;
  date: string;
  /** The status as written: its value, or the whole `## Status` section. */
  status: string;
}

function sideOf(md: string | undefined, names: AdrNames): Side {
  const text = md ?? '';
  const reading = readAdr(text, names);
  const lines = text.split(/\r?\n/);
  const inUnit = new Set<number>();
  const units = new Map<string, UnitText>();
  for (const u of reading.units) {
    const own: number[] = [];
    for (let n = u.line; n <= u.end; n++) {
      const nested = reading.units.some(
        (o) => o !== u && o.line > u.line && o.line <= n && n <= o.end && o.end <= u.end,
      );
      if (!nested) own.push(n);
      inUnit.add(n);
    }
    const lead = /^\s*\d+[.)]\s+\*\*(.+?)\*\*/.exec(lines[u.line - 1] ?? '')?.[1];
    const key = u.anchor ?? `item: ${lead ?? u.name}`;
    if (!units.has(key))
      units.set(key, { unit: u, text: own.map((n) => lines[n - 1] ?? '').join('\n'), lines: own });
  }
  // Front matter, the status and the date are read on their own.
  const skip = new Set<number>();
  if (lines[0] === '---') {
    const close = lines.indexOf('---', 1);
    for (let n = 1; n <= (close === -1 ? 0 : close + 1); n++) skip.add(n);
  }
  if (reading.status && reading.status.form !== 'section') skip.add(reading.status.line);
  const dates: string[] = [];
  lines.forEach((l, i) => {
    if (!inUnit.has(i + 1) && DATE_LINE.test(l)) {
      skip.add(i + 1);
      dates.push(l.trim());
    }
  });
  const outside = new Map<string, string[]>();
  const statusLines: string[] = [];
  const firstSection = reading.sections[0]?.line ?? lines.length + 1;
  lines.forEach((l, i) => {
    const n = i + 1;
    if (inUnit.has(n) || skip.has(n)) return;
    const sec = reading.sections.findLast((s) => s.line <= n);
    if (sec && /^status\b/i.test(sec.heading)) {
      if (sec.line !== n) statusLines.push(l);
      return;
    }
    const what = n < firstSection || !sec ? 'preamble' : `section ${sec.heading}`;
    const list = outside.get(what) ?? [];
    list.push(l);
    outside.set(what, list);
  });
  return {
    reading,
    lines,
    units,
    outside: new Map([...outside].map(([k, v]) => [k, v.join('\n').trim()])),
    date: dates.join('\n'),
    status: statusLines.length > 0 ? statusLines.join('\n').trim() : (reading.status?.value ?? ''),
  };
}

/**
 * What changed between two versions of an ADR (ADR 0009, decision 5): each
 * unit that changed, matched by anchor or by an item's bold lead, with its
 * kind, and each part outside the units that changed. `undefined` is a side
 * where the file doesn't exist.
 */
export function diffAdr(
  before: string | undefined,
  after: string | undefined,
  names: AdrNames = NO_NAMES,
): AdrChanges {
  const a = sideOf(before, names);
  const b = sideOf(after, names);
  const units: UnitChange[] = [];
  for (const [key, x] of a.units) {
    const y = b.units.get(key);
    const kind = y ? kindOf(x.text, y.text) : 'removed';
    if (kind)
      units.push({
        before: key,
        after: y ? key : null,
        kind,
        name: (y ?? x).unit.name,
        rulesBefore: x.unit.rules,
        rulesAfter: y?.unit.rules ?? [],
        ...acceptanceMark(kind, x.text, y?.text ?? ''),
      });
  }
  for (const [key, y] of b.units)
    if (!a.units.has(key))
      units.push({
        before: null,
        after: key,
        kind: 'added',
        name: y.unit.name,
        rulesBefore: [],
        rulesAfter: y.unit.rules,
      });

  const outside: OutsideChange[] = [];
  const sa = a.status;
  const sb = b.status;
  if (sa !== sb)
    outside.push({
      what: 'status',
      kind: ENDING.test(sb) && !ENDING.test(sa) ? 'status' : 'cosmetic',
    });
  if (a.date !== b.date) outside.push({ what: 'date', kind: 'cosmetic' });
  const parts = new Set([...a.outside.keys(), ...b.outside.keys()]);
  for (const what of parts) {
    const x = a.outside.get(what);
    const y = b.outside.get(what);
    if (before === undefined || after === undefined) continue;
    const kind = x === undefined ? 'added' : y === undefined ? 'removed' : kindOf(x, y);
    if (kind && !((x ?? '') === '' && (y ?? '') === ''))
      outside.push({ what, kind, ...acceptanceMark(kind, x ?? '', y ?? '') });
  }
  return { units, outside };
}

/**
 * An ADR's front matter less its status line and its date lines, or `null` when it has
 * none. The early-stop verdict compares it at the base and now (Q198), since `diffAdr`
 * lists front matter only through the status and the date.
 */
export function frontMatterRest(md: string | undefined, names: AdrNames = NO_NAMES): string | null {
  const text = md ?? '';
  const lines = text.split(/\r?\n/);
  const close = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  if (close <= 0) return null;
  const status = readAdr(text, names).status;
  const statusLine = status?.form === 'front matter' ? status.line : 0;
  return lines
    .slice(1, close)
    .filter((l, i) => i + 2 !== statusLine && !DATE_LINE.test(l))
    .join('\n');
}

/**
 * Each unit of an ADR by the key `diffAdr` matches it by (its anchor, or `item: <bold lead>`),
 * with its own text: its lines, less the units nested in it, and which lines those are.
 */
export function unitTexts(
  md: string | undefined,
  names: AdrNames = NO_NAMES,
): Map<string, UnitText> {
  return sideOf(md, names).units;
}

/**
 * Each part of an ADR outside its units, by the name `diffAdr` lists its change under
 * (`preamble` or `section <heading>`), its status as written and its date lines: the text the work
 * list's items for changes outside the units diff (ADR 0012, amended 2026-12-16).
 */
export function outsideTexts(
  md: string | undefined,
  names: AdrNames = NO_NAMES,
): { parts: Map<string, string>; status: string; date: string } {
  const side = sideOf(md, names);
  return { parts: side.outside, status: side.status, date: side.date };
}
