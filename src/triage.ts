// `archeion triage` (ADR 0009, decision 6, amended by ADR 0012): what the skill
// needs to bring the registry in step with the ADRs, read without a model. For
// every ADR: its units with their `Rules:` lines and the rules citing them, the
// mismatches between the two, the items under its alternatives sections and the
// blocks the reader couldn't place. For each ADR changed since the base: what
// each change did, with each changed unit's text at the base and now. Then the
// rules those units name or are cited by, once each, and whether `/archeion
// update` can stop early. `--changed` keeps only the ADRs changed since the
// base, and with `--json` adds the update's work list (work.ts) and what an update
// looks up first, and lists only what it needs of each ADR (ADR 0013). The JSON is
// the skill's input, not part of the registry format, and carries its own version.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  adrFileNumber,
  type AdrNames,
  type AdrChanges,
  diffAdr,
  type Marker,
  type OutsideChange,
  readAdr,
  readBlocks,
  readRulesLines,
  RULES_LINE,
  type Status,
  type Unit,
  type UnitChange,
  unitTexts,
  frontMatterRest,
} from './adr.ts';
import { type BlockHint, factHints, hintLines } from './hints.ts';
import { CONFIG_FILE, fromRulesLines, homeRel, readText, toLf, type Workspace } from './config.ts';
import { commitOf, type Git, showAt } from './git.ts';
import { citedBy, type LinkedAdr, type RuleLinks, ruleLinks, unitMismatches } from './links.ts';
import { findBase, readState, STATE_FILE } from './pairing.ts';
import { movedKeys, readRefsAtBase, repoints } from './at-base.ts';
import { adrDir, conceptsOf, readAdrs, readRegistry, type Registry, rulesOf } from './registry.ts';
import {
  commitsSince,
  type Conventions,
  type ListedCommit,
  NO_FACTS,
  renamesSince,
  targetPlaceholder,
  type WorkAdr,
  type WorkFacts,
  type WorkItem,
  workList,
} from './work.ts';

/**
 * 2 from 0.5.0: units' text, the citing rules, `earlyStop`, the acceptance mark and `work`
 * (ADR 0012). 3 from 0.6.0: the opening facts and the shorter work list of `--changed`
 * (ADR 0013, decisions 5 and 7).
 */
export const TRIAGE_VERSION = 3;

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

/** A change to a unit, with the unit's own text on each side: `null` on a side it isn't on. */
export interface TriageUnitChange extends UnitChange {
  textAtBase: string | null;
  textNow: string | null;
}

export interface TriageChanges {
  units: TriageUnitChange[];
  outside: OutsideChange[];
}

type AdrChange = 'added' | 'changed' | 'removed';

export interface TriageAdr {
  /** The path from the repo root. */
  file: string;
  number: string;
  /** Whether check holds it to `Rules:` lines: at or above `rulesLinesFrom`, or with a line. */
  counted: boolean;
  status: Status | null;
  /** `added`, `changed` or `removed` since the base; `null` when unchanged or there is no base. */
  change: AdrChange | null;
  units: TriageUnit[];
  /** The items and headings under its alternatives sections: candidates for rejected rules. */
  alternatives: { line: number; text: string }[];
  markers: Marker[];
  unparsed: { from: number; to: number; what: string }[];
  /** What each change did, when the ADR changed since the base. */
  changes: TriageChanges | null;
}

/** A rule a changed unit names or is cited by, with its events' type, date and ref only. */
export interface TriageRule {
  id: string;
  statement: string | null;
  status: string | null;
  events: { type: string | null; date: string | null; ref: string | null }[];
}

interface Common {
  version: typeof TRIAGE_VERSION;
  /** The base the changes are read against, or `null` when pairing has none yet. */
  base: { commit: string; name: string } | null;
  notes: string[];
  /**
   * The early-stop test of `/archeion update` (ADR 0012, decision 5): the base is set, and
   * no ADR changed or every change is `cosmetic`, with no status and no acceptance line changed.
   */
  earlyStop: boolean;
  /** The rules the changed units name on their `Rules:` lines or are cited by, once each. */
  rules: TriageRule[];
}

export interface Triage extends Common {
  adrs: TriageAdr[];
  /** ADRs the reader found no units in: candidates for names under the `adr` key. */
  withoutUnits: string[];
}

/** A changed unit in `--changed`: its own mismatches, only when its ADR is counted. */
export type ChangedUnit = Omit<TriageUnit, 'mismatches'> & { mismatches?: string[] };

/** A changed unit still in its ADR, as `--json --changed` lists it (ADR 0013, decision 7). */
export interface ListedUnit {
  name: string;
  anchor: string | null;
  /** The ids on its `Rules:` lines, bears-on lines included. */
  rules: string[];
  /** Those of them on a bears-on line; left out when there are none. */
  bearsOn?: string[];
  /**
   * An added or changed unit: the first line of each block likely to be a fact, counted in
   * the unit's own text from 1, as the hunks of its item's `diff` count them.
   */
  facts?: number[];
}

export interface ChangedAdr {
  file: string;
  number: string;
  counted: boolean;
  status: Status | null;
  change: AdrChange;
  /** The changed units as they are now, or as they were at the base once removed. */
  units: ChangedUnit[];
  /** What each change did; the units' text is on their items in `work` (question 219). */
  changes: AdrChanges;
  unparsed: { from: number; to: number; what: string }[];
  /** What `--json` lists in place of `units`. */
  listed: ListedUnit[];
}

/** A rule in `--changed`, with the fields `TriageRule` leaves out that an update needs (question 219). */
export interface ChangedRule extends TriageRule {
  target?: string;
  related?: string[];
  supersededBy?: string;
}

/**
 * `triage --changed` (ADR 0012, decision 3, amended 2026-12-16): only the ADRs changed
 * since the base, and the update's work list with what its items point to.
 */
export interface TriageChanged extends Omit<Common, 'rules'> {
  /** The rules in full scope (question 215): the rules the changed units name or are cited by first. */
  rules: ChangedRule[];
  /** The other rules citing a changed ADR, with id, statement and status only. */
  candidates: { id: string; statement: string | null; status: string | null }[];
  conventions: Conventions;
  /** The commits since the base that touched a changed ADR file, by short sha. */
  commits: Record<string, ListedCommit>;
  adrs: ChangedAdr[];
  work: WorkItem[];
}

/** What an update looks up before it starts, printed with the list (ADR 0013, decision 5). */
export interface OpeningFacts {
  /** The CLI's version. */
  cli: string;
  /** The Archeion folder, from the repo root. */
  folder: string;
  /** `archeion.json` and `state.json` as written; `null` when the file is missing. */
  config: unknown;
  state: unknown;
}

/** An ADR in `--json --changed` (ADR 0013, decision 7): what each change did is on its items. */
export interface ListedAdr {
  file: string;
  number: string;
  /** The status as written. */
  status: string | null;
  units: ListedUnit[];
  unparsed: { from: number; to: number; what: string }[];
}

/** What `triage --json --changed` prints. */
export interface ChangedJson extends OpeningFacts, Omit<TriageChanged, 'adrs'> {
  adrs: ListedAdr[];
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
  /**
   * The link keys of unchanged bare refs whose file at the base left its path, by
   * `eventAt` (ADR 0003, amended 2026-12-16); none when left out.
   */
  keysAt?: ReadonlyMap<string, string[]>;
  /** What the work list reads from the registry's concepts and local git; none when left out. */
  work?: WorkFacts;
}

/** The units of one text of an ADR, as triage lists them. */
function unitsOf(
  text: string,
  units: Unit[],
  linked: LinkedAdr,
  links: RuleLinks,
  names: AdrNames,
): TriageUnit[] {
  const hints = factHints(
    hintLines(text),
    units.map((u) => ({ start: u.line, end: u.end, kind: u.kind })),
    blockStarts(text),
    names.hints,
  );
  return units.map((u) => ({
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
  }));
}

/** One ADR read: its full entry, and its changed units with the rule ids they bring in. */
interface Read {
  adr: TriageAdr;
  changed: ChangedUnit[];
  listed: ListedUnit[];
  ruleIds: string[];
  /** Its front matter differs, status and date lines aside (Q198). Not in the output. */
  frontMatter: boolean;
  /** Its text at the base and now, for the work list. */
  base: string | undefined;
  head: string | undefined;
}

/** A changed unit still in its ADR, for `--json --changed`: its ids and its likely facts. */
function listedUnit(u: TriageUnit, kind: string, ownLines: number[]): ListedUnit {
  const facts =
    kind === 'added' || kind === 'changed'
      ? u.blocks.flatMap((b) => (b.fact ? [ownLines.indexOf(b.line) + 1] : []))
      : [];
  return {
    name: u.name,
    anchor: u.anchor,
    rules: u.rules,
    ...(u.bearsOn.length > 0 ? { bearsOn: u.bearsOn } : {}),
    // 0 is a line of a unit nested in this one, which has an entry of its own when it changed.
    ...(facts.some((n) => n > 0) ? { facts: facts.filter((n) => n > 0) } : {}),
  };
}

function readOne(
  f: TriageInput['files'][number],
  input: TriageInput,
  links: RuleLinks,
): Read | undefined {
  const rel = f.path.slice(input.adrDir.length + 1);
  const number = adrFileNumber(rel, input.names.files);
  if (number === undefined) return undefined;
  const linked = { number, file: rel };
  const text = f.head ?? f.base ?? '';
  const reading = readAdr(text, input.names);
  const units = unitsOf(text, reading.units, linked, links, input.names);
  const change: TriageAdr['change'] =
    input.base === null || f.base === f.head
      ? null
      : f.base === undefined
        ? 'added'
        : f.head === undefined
          ? 'removed'
          : 'changed';
  const counted = fromRulesLines(number, input.rulesLinesFrom) || readRulesLines(text).length > 0;
  const changed: ChangedUnit[] = [];
  const listedUnits: ListedUnit[] = [];
  const ruleIds: string[] = [];
  let changes: TriageChanges | null = null;
  if (change !== null) {
    const diff = diffAdr(f.base, f.head, input.names);
    const atBase = unitTexts(f.base, input.names);
    const now = unitTexts(f.head, input.names);
    // Units are found by their first line on each side.
    const listedNow = new Map(units.map((u) => [u.line, u]));
    const baseText = f.base ?? '';
    const listedAtBase = new Map(
      unitsOf(baseText, readAdr(baseText, input.names).units, linked, links, input.names).map(
        (u) => [u.line, u],
      ),
    );
    const seen = new Set<TriageUnit>();
    changes = {
      units: diff.units.map((c) => {
        const was = c.before === null ? undefined : atBase.get(c.before);
        const is = c.after === null ? undefined : now.get(c.after);
        const isListed = is && listedNow.get(is.unit.line);
        const wasListed = was && listedAtBase.get(was.unit.line);
        const listed = isListed ?? wasListed;
        if (listed && !seen.has(listed)) {
          seen.add(listed);
          const { mismatches, ...rest } = listed;
          changed.push(counted && isListed ? { ...rest, mismatches } : rest);
          if (is && isListed) listedUnits.push(listedUnit(isListed, c.kind, is.lines));
        }
        for (const side of [isListed, wasListed])
          if (side) ruleIds.push(...side.rules, ...side.citedBy);
        return { ...c, textAtBase: was?.text ?? null, textNow: is?.text ?? null };
      }),
      outside: diff.outside,
    };
  }
  return {
    adr: {
      file: f.path,
      number,
      counted,
      status: reading.status ?? null,
      change,
      units,
      alternatives: alternativesOf(text, reading.sections),
      markers: reading.markers,
      unparsed: reading.unparsed,
      changes,
    },
    changed,
    listed: listedUnits,
    ruleIds,
    frontMatter:
      change !== null &&
      frontMatterRest(f.base, input.names) !== frontMatterRest(f.head, input.names),
    base: f.base,
    head: f.head,
  };
}

const str = (o: object, k: string): string | null => {
  const v: unknown = Reflect.get(o, k);
  return typeof v === 'string' ? v : null;
};

/**
 * The rules the ids name, once each in the order first named, as the triage lists them;
 * with `fields`, also their `target`, `related` and `supersededBy` (`--changed`).
 */
function rulesNamed(
  ids: string[],
  rules: object[],
  links: RuleLinks,
  fields = false,
): ChangedRule[] {
  const byId = new Map<string, object>();
  for (const r of rules) {
    const id = str(r, 'id');
    if (id !== null && !byId.has(id)) byId.set(id, r);
  }
  const out = new Map<string, ChangedRule>();
  for (const name of ids) {
    const id = links.idOf.get(name);
    const r = id === undefined ? undefined : byId.get(id);
    if (id === undefined || r === undefined || out.has(id)) continue;
    const events: unknown = Reflect.get(r, 'events');
    out.set(id, {
      id,
      statement: str(r, 'statement'),
      status: str(r, 'status'),
      events: (Array.isArray(events) ? (events as unknown[]) : [])
        .filter((e): e is object => typeof e === 'object' && e !== null)
        .map((e) => ({ type: str(e, 'type'), date: str(e, 'date'), ref: str(e, 'ref') })),
      ...(fields ? ruleFields(r) : {}),
    });
  }
  return [...out.values()];
}

/** A rule's `target`, `related` and `supersededBy`, when it has them (question 219). */
function ruleFields(r: object): Pick<ChangedRule, 'target' | 'related' | 'supersededBy'> {
  const target = str(r, 'target');
  const related: unknown = Reflect.get(r, 'related');
  const supersededBy = str(r, 'supersededBy');
  const ids = Array.isArray(related)
    ? (related as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
  return {
    ...(target === null ? {} : { target }),
    ...(ids.length > 0 ? { related: ids } : {}),
    ...(supersededBy === null ? {} : { supersededBy }),
  };
}

/**
 * ADR 0012, decision 5: with a base, every ADR is unchanged, or changed (not added or
 * removed) with every change to its units and outside them `cosmetic`, its status
 * unchanged and no acceptance line touched. An ADR that changed with no change listed
 * (a front-matter key, blank lines at a part's edge) blocks it too (Q196), and so does
 * one whose front matter changed beside the status and date lines (Q198).
 */
function earlyStopOf(base: Triage['base'], reads: Read[]): boolean {
  return (
    base !== null &&
    reads.every(
      ({ adr: a, frontMatter }) =>
        a.change === null ||
        (a.change === 'changed' &&
          !frontMatter &&
          a.changes !== null &&
          a.changes.units.length + a.changes.outside.length > 0 &&
          a.changes.units.every((c) => c.kind === 'cosmetic' && !c.acceptance) &&
          a.changes.outside.every(
            (c) => c.kind === 'cosmetic' && c.what !== 'status' && !c.acceptance,
          )),
    )
  );
}

function readAll(input: TriageInput): { read: Read[]; common: Common; links: RuleLinks } {
  const links = ruleLinks(input.rules, input.keysAt);
  const read = input.files
    .map((f) => readOne(f, input, links))
    .filter((r) => r !== undefined)
    .toSorted(
      (a, b) => Number(a.adr.number) - Number(b.adr.number) || a.adr.file.localeCompare(b.adr.file),
    );
  return {
    read,
    links,
    common: {
      version: TRIAGE_VERSION,
      base: input.base,
      notes: input.notes,
      earlyStop: earlyStopOf(input.base, read),
      rules: rulesNamed(
        read.flatMap((r) => r.ruleIds),
        input.rules,
        links,
      ),
    },
  };
}

/** The triage of a set of ADR files, without git or the file system. */
export function triage(input: TriageInput): Triage {
  const { read, common } = readAll(input);
  const adrs = read.map((r) => r.adr);
  return {
    ...common,
    adrs,
    withoutUnits: adrs
      .filter((a) => a.change !== 'removed' && a.units.length === 0)
      .map((a) => a.file),
  };
}

/**
 * `triage --changed` (ADR 0012, decision 3, amended 2026-12-16): for each ADR changed since
 * the base, only its changed units, its changes and its `unparsed` blocks, then the work
 * list and what its items point to. With no base, no ADRs and no items: the notes say why.
 */
export function triageChanged(input: TriageInput): TriageChanged {
  const { read, common, links } = readAll(input);
  const facts = input.work ?? NO_FACTS;
  const adrs: ChangedAdr[] = [];
  const toWork: WorkAdr[] = [];
  for (const r of read) {
    const a = r.adr;
    if (a.change === null || a.changes === null) continue;
    adrs.push({
      file: a.file,
      number: a.number,
      counted: a.counted,
      status: a.status,
      change: a.change,
      units: r.changed,
      changes: {
        units: a.changes.units.map(({ textAtBase: _b, textNow: _n, ...c }) => c),
        outside: a.changes.outside,
      },
      unparsed: a.unparsed,
      listed: r.listed,
    });
    toWork.push({
      file: a.file,
      number: a.number,
      change: a.change,
      changes: a.changes,
      ruleIds: r.ruleIds,
      frontMatter: r.frontMatter
        ? {
            base: frontMatterRest(r.base, input.names),
            now: frontMatterRest(r.head, input.names),
          }
        : null,
      base: r.base,
      head: r.head,
      alternatives: newAlternatives(a, r.base, input.names),
    });
  }
  const work = workList(toWork, {
    adrDir: input.adrDir,
    names: input.names,
    rules: input.rules,
    links,
    facts,
    filesNow: input.files.filter((f) => f.head !== undefined).map((f) => f.path),
    ...(input.keysAt === undefined ? {} : { keysAt: input.keysAt }),
  });
  const { rules: _listed, ...rest } = common;
  const compact = rulesNamed(work.compact, input.rules, links);
  return {
    ...rest,
    rules: rulesNamed(work.full, input.rules, links, true),
    candidates: compact.map((r) => ({ id: r.id, statement: r.statement, status: r.status })),
    conventions: facts.conventions,
    commits: work.commits,
    adrs,
    work: work.items,
  };
}

/** What `triage --json --changed` prints: the opening facts, and each ADR cut to what an update needs. */
export function changedJson(t: TriageChanged, opening: OpeningFacts): ChangedJson {
  const { version, adrs, work, ...rest } = t;
  return {
    version,
    cli: opening.cli,
    folder: opening.folder,
    config: opening.config,
    state: opening.state,
    ...rest,
    adrs: adrs.map((a) => ({
      file: a.file,
      number: a.number,
      status: a.status?.value ?? null,
      units: a.listed,
      unparsed: a.unparsed,
    })),
    work,
  };
}

/** An added ADR's alternatives, or those a changed ADR gained since the base; none once removed. */
function newAlternatives(
  a: TriageAdr,
  base: string | undefined,
  names: AdrNames,
): { line: number; text: string }[] {
  if (a.change === 'added') return a.alternatives;
  if (a.change !== 'changed' || base === undefined) return [];
  const before = new Set(alternativesOf(base, readAdr(base, names).sections).map((x) => x.text));
  return a.alternatives.filter((x) => !before.has(x.text));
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

/** The registry, or none with a note while `init` hasn't written a readable registry yet. */
function registryNow(root: string, notes: string[]): Registry | undefined {
  try {
    return readRegistry(root);
  } catch (e) {
    notes.push(`no rules read: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

/**
 * `archeion triage`: the ADRs as they are in the working tree, so edits not yet
 * committed show, against the base pairing uses (or `--base`).
 */
export function triageInput(ws: Workspace, git: Git, opts: { base?: string } = {}): TriageInput {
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
  // LF, as the working tree is read, so an ADR committed with CRLF isn't changed.
  const atBase = (p: string) => {
    const text = base === null ? undefined : showAt(git, base.commit, p);
    return text === undefined ? undefined : toLf(text);
  };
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
  const reg = registryNow(ws.repoRoot, notes);
  // Bare refs the base already had name the ADR they meant then (ADR 0003, amended 2026-12-16).
  const adrsNow = readAdrs(ws.repoRoot);
  const at =
    reg === undefined || base === null ? undefined : readRefsAtBase(git, base.commit, reg, adrsNow);
  const ruled = reg === undefined ? [] : rulesOf(reg);
  return {
    adrDir: dir,
    names,
    rulesLinesFrom: ws.config.rulesLinesFrom,
    rules: ruled.map(({ rule }) => rule),
    files,
    base,
    notes,
    keysAt: at === undefined ? new Map<string, string[]>() : movedKeys(at),
    work: {
      ...(base === null
        ? { commits: new Map(), byFile: new Map(), renames: new Map() }
        : { ...commitsSince(git, base.commit), renames: renamesSince(git, base.commit, dir) }),
      conventions: {
        target: inRepo ? targetPlaceholder(git) : NO_FACTS.conventions.target,
        concepts: (reg === undefined ? [] : conceptsOf(reg)).map((c) => ({
          id: c.id,
          prefix: c.prefix,
          name: c.name,
          description: c.description,
        })),
      },
      conceptOf: new Map(ruled.map(({ concept, rule }) => [rule.id, concept])),
      repoints: at === undefined ? [] : repoints(at, adrsNow),
    },
  };
}

/** The opening facts of the workspace, with the version of the CLI that runs. */
export function openingFacts(ws: Workspace, cli: string): OpeningFacts {
  const json = (name: string): unknown => {
    const path = join(ws.home, name);
    return existsSync(path) ? JSON.parse(readText(path)) : null;
  };
  return { cli, folder: homeRel(), config: json(CONFIG_FILE), state: json(STATE_FILE) };
}

/** `archeion triage` on the workspace: every ADR. */
export const runTriage = (ws: Workspace, git: Git, opts: { base?: string } = {}): Triage =>
  triage(triageInput(ws, git, opts));

// --- The text output -----------------------------------------------------------------

/**
 * The opening of the line that says there is nothing for an agent to do (ADR 0012,
 * decision 6). CLI surface: `docs/cli.md` lists it beside the format notice, so it
 * changes only after a warning. What follows it on the line may change.
 */
export const NOTHING_TO_DO = 'nothing for an agent to do: run archeion check --record';

/** The line, when the early-stop test holds and `check` passes; why, after the fixed text. */
function nothingToDo(t: Common, adrs: { change: AdrChange | null }[]): string {
  const since = t.base ? ` since ${t.base.name}` : '';
  return adrs.some((a) => a.change !== null)
    ? `${NOTHING_TO_DO} (every ADR change${since} is cosmetic)`
    : `${NOTHING_TO_DO} (no ADR changed${since})`;
}

const changeLine = (what: string, c: { kind: string; acceptance?: true }): string =>
  `  change: ${what} ${c.kind}${c.acceptance ? ' (acceptance line)' : ''}`;

function changeLines(out: string[], changes: AdrChanges): void {
  for (const c of changes.units) out.push(changeLine(c.name, c));
  for (const c of changes.outside) out.push(changeLine(c.what, c));
}

function unitLines(out: string[], u: ChangedUnit): void {
  const rules = u.rules.length > 0 ? u.rules.join(', ') : 'no Rules: line';
  const cited = u.citedBy.length > 0 ? `; cited by ${u.citedBy.join(', ')}` : '';
  out.push(`  ${u.name} (line ${u.line}): ${rules}${cited}`);
  for (const m of u.mismatches ?? []) out.push(`    mismatch: ${m}`);
}

/** Options for the text output: `nothingToDo` when `check` passed and the early-stop test holds. */
export interface FormatOptions {
  nothingToDo?: boolean;
}

/** The triage for a person: changed ADRs in full, then the rest one line each. */
export function formatTriage(t: Triage, opts: FormatOptions = {}): string {
  const out: string[] = [];
  const changed = t.adrs.filter((a) => a.change !== null);
  out.push(
    `archeion triage: ${t.adrs.length} ADR(s)${t.base ? `, ${changed.length} changed since ${t.base.name}` : ''}`,
  );
  if (opts.nothingToDo && t.earlyStop) out.push(nothingToDo(t, t.adrs));
  for (const n of t.notes) out.push(`note    ${n}`);
  for (const a of t.adrs) {
    const full = a.change !== null || a.units.some((u) => u.mismatches.length > 0);
    const head = `${a.file}${a.change ? ` (${a.change})` : ''}${a.counted ? '' : ' [not counted]'}: ${a.units.length} unit(s)`;
    out.push('', head);
    if (!full) continue;
    for (const u of a.units) unitLines(out, u);
    if (a.changes) changeLines(out, a.changes);
    for (const x of a.alternatives) out.push(`  alternative (line ${x.line}): ${x.text}`);
    for (const x of a.unparsed) out.push(`  unparsed (lines ${x.from}-${x.to}): ${x.what}`);
  }
  if (t.withoutUnits.length > 0)
    out.push('', `ADRs with no units (${t.withoutUnits.length}): ${t.withoutUnits.join(', ')}`);
  return `${out.join('\n')}\n`;
}

/** `triage --changed` for a person: each changed ADR's changed units, changes and unparsed blocks. */
export function formatTriageChanged(t: TriageChanged, opts: FormatOptions = {}): string {
  const out: string[] = [];
  // With no base, only the notes, which say why (ADR 0012, decision 3).
  if (t.base !== null) {
    out.push(`archeion triage --changed: ${t.adrs.length} ADR(s) changed since ${t.base.name}`);
    if (opts.nothingToDo && t.earlyStop) out.push(nothingToDo(t, t.adrs));
  }
  for (const n of t.notes) out.push(`note    ${n}`);
  for (const a of t.adrs) {
    out.push(
      '',
      `${a.file} (${a.change})${a.counted ? '' : ' [not counted]'}: ${a.units.length} changed unit(s)`,
    );
    for (const u of a.units) unitLines(out, u);
    changeLines(out, a.changes);
    for (const x of a.unparsed) out.push(`  unparsed (lines ${x.from}-${x.to}): ${x.what}`);
  }
  return `${out.join('\n')}\n`;
}
