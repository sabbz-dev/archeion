// `archeion triage` (ADR 0009, decision 6): what the skill needs to bring the
// registry in step with the ADRs, read without a model. For every ADR: its
// units with their `Rules:` lines and the rules citing them, the mismatches
// between the two, the items under its alternatives sections and the blocks
// the reader couldn't place; and for each ADR changed since the base, what
// each change did. The JSON is the skill's input, not part of the registry
// format, and carries its own version.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  type AdrChanges,
  adrFileNumber,
  type AdrNames,
  diffAdr,
  type Marker,
  readAdr,
  readBlocks,
  readRulesLines,
  RULES_LINE,
  type Status,
} from './adr.ts';
import { type BlockHint, factHints, hintLines } from './hints.ts';
import { fromRulesLines, homeRel, readText, type Workspace } from './config.ts';
import { commitOf, type Git } from './git.ts';
import { citedBy, ruleLinks, unitMismatches } from './links.ts';
import { findBase, readState, STATE_FILE } from './pairing.ts';
import { adrDir, readRegistry, rulesOf } from './registry.ts';

export const TRIAGE_VERSION = 1;

export interface TriageUnit {
  name: string;
  kind: string;
  line: number;
  end: number;
  anchor: string | null;
  /** The ids on its `Rules:` lines, bears-on lines included. */
  rules: string[];
  bearsOn: string[];
  /** The rules with an event citing it. */
  citedBy: string[];
  notes: { line: number; date: string }[];
  mismatches: string[];
  /**
   * Each block of the unit, headings and `Rules:` lines aside, with whether it's
   * likely a fact and, when it isn't, the rule that set it aside (ADR 0010). A guide.
   */
  blocks: BlockHint[];
}

export interface TriageAdr {
  /** The path from the repo root. */
  file: string;
  number: string;
  /** Whether check holds it to `Rules:` lines: at or above `rulesLinesFrom`, or with a line. */
  counted: boolean;
  status: Status | null;
  /** `added`, `changed` or `removed` since the base; `null` when unchanged or there is no base. */
  change: 'added' | 'changed' | 'removed' | null;
  units: TriageUnit[];
  /** The items and headings under its alternatives sections: candidates for rejected rules. */
  alternatives: { line: number; text: string }[];
  markers: Marker[];
  unparsed: { from: number; to: number; what: string }[];
  /** What each change did, when the ADR changed since the base. */
  changes: AdrChanges | null;
}

export interface Triage {
  version: typeof TRIAGE_VERSION;
  /** The base the changes are read against, or `null` when pairing has none yet. */
  base: { commit: string; name: string } | null;
  notes: string[];
  adrs: TriageAdr[];
  /** ADRs the reader found no units in: candidates for names under the `adr` key. */
  withoutUnits: string[];
}

export interface TriageInput {
  adrDir: string;
  names: AdrNames;
  rulesLinesFrom: string;
  /** Rules as parsed JSON. */
  rules: object[];
  /** Each ADR's path from the repo root, with its text at the base and now; `undefined` where absent. */
  files: { path: string; base: string | undefined; head: string | undefined }[];
  base: { commit: string; name: string } | null;
  notes: string[];
}

/** The triage of a set of ADR files, without git or the file system. */
export function triage(input: TriageInput): Triage {
  const links = ruleLinks(input.rules);
  const adrs: TriageAdr[] = [];
  for (const f of input.files) {
    const rel = f.path.slice(input.adrDir.length + 1);
    const number = adrFileNumber(rel, input.names.files);
    if (number === undefined) continue;
    const linked = { number, file: rel };
    const text = f.head ?? f.base ?? '';
    const reading = readAdr(text, input.names);
    const hints = factHints(
      hintLines(text),
      reading.units.map((u) => ({ start: u.line, end: u.end, kind: u.kind })),
      blockStarts(text),
      input.names.hints,
    );
    const change: TriageAdr['change'] =
      input.base === null || f.base === f.head
        ? null
        : f.base === undefined
          ? 'added'
          : f.head === undefined
            ? 'removed'
            : 'changed';
    adrs.push({
      file: f.path,
      number,
      counted: fromRulesLines(number, input.rulesLinesFrom) || readRulesLines(text).length > 0,
      status: reading.status ?? null,
      change,
      units: reading.units.map((u) => ({
        name: u.name,
        kind: u.kind,
        line: u.line,
        end: u.end,
        anchor: u.anchor,
        rules: u.rules,
        bearsOn: u.bearsOn,
        citedBy: citedBy(links, linked, u),
        notes: u.notes,
        mismatches: unitMismatches(links, linked, u).map((m) => m.message),
        blocks: [...hints.values()]
          .filter((h) => h.line >= u.line && h.line <= u.end)
          .toSorted((a, b) => a.line - b.line),
      })),
      alternatives: alternativesOf(text, reading.sections),
      markers: reading.markers,
      unparsed: reading.unparsed,
      changes: change === null ? null : diffAdr(f.base, f.head, input.names),
    });
  }
  adrs.sort((a, b) => Number(a.number) - Number(b.number) || a.file.localeCompare(b.file));
  return {
    version: TRIAGE_VERSION,
    base: input.base,
    notes: input.notes,
    adrs,
    withoutUnits: adrs
      .filter((a) => a.change !== 'removed' && a.units.length === 0)
      .map((a) => a.file),
  };
}

const HINTED_KINDS = new Set(['paragraph', 'item', 'table', 'code', 'quote']);

/** The first line of each block the hints read: no headings, front matter, breaks or `Rules:` lines. */
function blockStarts(md: string): number[] {
  return readBlocks(md)
    .filter((b) => HINTED_KINDS.has(b.kind) && !RULES_LINE.test(b.text))
    .map((b) => b.from);
}

/** The top-level items and the sub-headings under each alternatives section. */
function alternativesOf(
  md: string,
  sections: { line: number; kind: string }[],
): { line: number; text: string }[] {
  const blocks = readBlocks(md);
  const out: { line: number; text: string }[] = [];
  sections.forEach((s, i) => {
    if (s.kind !== 'alternatives') return;
    const end = sections[i + 1]?.line ?? Infinity;
    for (const b of blocks)
      if (
        b.from > s.line &&
        b.from < end &&
        ((b.kind === 'item' && b.depth === 0) || (b.kind === 'heading' && (b.level ?? 0) > 2))
      )
        out.push({ line: b.from, text: b.text.replace(/^#+\s*/, '').trim() });
  });
  return out;
}

// --- The workspace ------------------------------------------------------------------

/** The ADR files in the working tree, and those one folder down, as paths from the repo root. */
function adrPathsNow(root: string, dir: string, names: AdrNames): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  const out: string[] = [];
  for (const e of readdirSync(abs, { withFileTypes: true }))
    if (e.isFile()) out.push(e.name);
    else if (e.isDirectory())
      for (const f of readdirSync(join(abs, e.name), { withFileTypes: true }))
        if (f.isFile()) out.push(`${e.name}/${f.name}`);
  return out.filter((p) => adrFileNumber(p, names.files) !== undefined).map((p) => `${dir}/${p}`);
}

/** The registry's rules, or none with a note while `init` hasn't written a readable registry yet. */
function rulesNow(root: string, notes: string[]): object[] {
  try {
    return rulesOf(readRegistry(root)).map(({ rule }) => rule);
  } catch (e) {
    notes.push(`no rules read: ${e instanceof Error ? e.message : String(e)}`);
    return [];
  }
}

/**
 * `archeion triage`: the ADRs as they are in the working tree, so edits not yet
 * committed show, against the base pairing uses (or `--base`).
 */
export function runTriage(ws: Workspace, git: Git, opts: { base?: string } = {}): Triage {
  const dir = adrDir();
  const names = ws.config.adr;
  const notes: string[] = [];
  let base: Triage['base'] = null;
  const inRepo = git.run(['rev-parse', '--is-inside-work-tree'])?.trim() === 'true';
  if (!inRepo) notes.push('no changes listed: not in a git repo');
  else if (!commitOf(git, 'HEAD')) notes.push('no changes listed: no commit yet');
  else {
    const stateFile = homeRel() === '.' ? STATE_FILE : `${homeRel()}/${STATE_FILE}`;
    const found = findBase(git, readState(ws.home), stateFile, opts.base);
    if (found.kind === 'commit') {
      base = { commit: found.commit, name: found.name };
      if (found.note) notes.push(found.note);
    } else if (found.kind === 'skip') notes.push(`no changes listed: ${found.note}`);
    else notes.push(`no changes listed: ${found.problem.message}`);
  }
  const atBase = (p: string) =>
    base === null ? undefined : git.run(['show', `${base.commit}:${p}`]);
  const paths = new Set(adrPathsNow(ws.repoRoot, dir, names));
  if (base !== null)
    for (const p of git
      .run(['ls-tree', '-r', '--name-only', base.commit, '--', dir])
      ?.split('\n') ?? [])
      if (p && adrFileNumber(p.slice(dir.length + 1), names.files) !== undefined) paths.add(p);
  const files = [...paths].map((path) => {
    const abs = join(ws.repoRoot, path);
    const head = existsSync(abs) ? readText(abs) : undefined;
    return { path, base: base === null ? head : atBase(path), head };
  });
  return triage({
    adrDir: dir,
    names,
    rulesLinesFrom: ws.config.rulesLinesFrom,
    rules: rulesNow(ws.repoRoot, notes),
    files,
    base,
    notes,
  });
}

// --- The text output -----------------------------------------------------------------

/** The triage for a person: changed ADRs in full, then the rest one line each. */
export function formatTriage(t: Triage): string {
  const out: string[] = [];
  const changed = t.adrs.filter((a) => a.change !== null);
  out.push(
    `archeion triage: ${t.adrs.length} ADR(s)${t.base ? `, ${changed.length} changed since ${t.base.name}` : ''}`,
  );
  for (const n of t.notes) out.push(`note    ${n}`);
  for (const a of t.adrs) {
    const full = a.change !== null || a.units.some((u) => u.mismatches.length > 0);
    const head = `${a.file}${a.change ? ` (${a.change})` : ''}${a.counted ? '' : ' [not counted]'}: ${a.units.length} unit(s)`;
    out.push('', head);
    if (!full) continue;
    for (const u of a.units) {
      const rules = u.rules.length > 0 ? u.rules.join(', ') : 'no Rules: line';
      const cited = u.citedBy.length > 0 ? `; cited by ${u.citedBy.join(', ')}` : '';
      out.push(`  ${u.name} (line ${u.line}): ${rules}${cited}`);
      for (const m of u.mismatches) out.push(`    mismatch: ${m}`);
    }
    if (a.changes) {
      for (const c of a.changes.units) out.push(`  change: ${c.name} ${c.kind}`);
      for (const c of a.changes.outside) out.push(`  change: ${c.what} ${c.kind}`);
    }
    for (const x of a.alternatives) out.push(`  alternative (line ${x.line}): ${x.text}`);
    for (const x of a.unparsed) out.push(`  unparsed (lines ${x.from}-${x.to}): ${x.what}`);
  }
  if (t.withoutUnits.length > 0)
    out.push('', `ADRs with no units (${t.withoutUnits.length}): ${t.withoutUnits.join(', ')}`);
  return `${out.join('\n')}\n`;
}
