// The update's work list (ADR 0012, amended 2026-12-16: the update work list). In
// `archeion triage --json --changed`, `work` has an item for each changed ADR, each
// changed unit, each change outside the units, each front-matter change and each ref
// to repoint. The items point into `adrs`, `rules`, `candidates`, `commits` and
// `conventions`, which are listed once. Every fact comes from the ADRs, the registry
// and local `git`; nothing is guessed from a statement's words. ADR 0013, decision 7
// groups the refs to repoint and cuts a commit's files at 20 names.
import {
  adrFileNumber,
  adrStem,
  type AdrNames,
  diffAdr,
  frontMatterRest,
  outsideTexts,
  sameAdr,
} from './adr.ts';
import type { Repoint } from './at-base.ts';
import type { Git } from './git.ts';
import { lineDiff } from './line-diff.ts';
import { eventKeys, type RuleLinks } from './links.ts';
import { eventAt } from './pairing.ts';
import { adrFileIn, compareVersions } from './registry.ts';

/** A commit since the base, as `git` gives it. */
export interface Commit {
  date: string;
  subject: string;
  /** The PR its subject names as `(#N)`, the last one when it names several. */
  pr: string | null;
  /** Every file it touched, renames read as a delete and an add. */
  files: string[];
}

/** How many of a commit's file names `commits` lists (ADR 0013, decision 7). */
const FILES_LISTED = 20;

/** A commit as `commits` lists it: its first 20 file names, and how many more it touched. */
export interface ListedCommit extends Commit {
  /** Left out when `files` has them all. */
  moreFiles?: number;
}

const listedCommit = (c: Commit): ListedCommit =>
  c.files.length > FILES_LISTED
    ? { ...c, files: c.files.slice(0, FILES_LISTED), moreFiles: c.files.length - FILES_LISTED }
    : c;

/** A concept as `conventions` lists it. */
export interface ConventionConcept {
  id: string;
  prefix: string;
  name: string;
  description: string;
}

/** The registry's conventions, listed once (question 219). */
export interface Conventions {
  /** The target placeholder: the next minor after the highest `vX.Y.Z` or `X.Y.Z` tag on HEAD's history, `0.1.0` with none. */
  target: string;
  concepts: ConventionConcept[];
}

/** What the work list reads beside the ADRs and the rules: the registry's concepts and local git. */
export interface WorkFacts {
  /** Each commit since the base, by short sha, newest first. */
  commits: Map<string, Commit>;
  /** The short shas of the commits that touched each file, by its path from the repo root. */
  byFile: Map<string, string[]>;
  /** The files under the ADR folder git reads as renamed since the base, old path to new. */
  renames: Map<string, string>;
  conventions: Conventions;
  /** Each rule's concept, by id. */
  conceptOf: Map<string, string>;
  /** The refs to repoint (questions 229, 231 and 232), from `repoints()`. */
  repoints: Repoint[];
}

export const NO_FACTS: WorkFacts = {
  commits: new Map(),
  byFile: new Map(),
  renames: new Map(),
  conventions: { target: '0.1.0', concepts: [] },
  conceptOf: new Map(),
  repoints: [],
};

/** A suggested event (question 220): one type, or the two the agent chooses between. */
export type Suggested = 'amended' | 'clarified or none' | 'withdrawn or superseded';

/** A line diff of a part on both sides, or its text when it is on one side only. */
type Body = { diff: string } | { text: string };

export interface AdrItem {
  item: 'adr';
  adr: string;
  change: 'added' | 'changed' | 'removed';
  /** Its scope (question 215): the ids of its rules in `rules` and in `candidates`. */
  rules: string[];
  candidates: string[];
  /**
   * An ADR that only moved: the ids of its rules whose every ref to it has a repoint item.
   * They are in neither list (question 240).
   */
  repointed?: string[];
  renamedFrom?: string;
  renamedTo?: string;
  /** An added ADR: the ADRs its text names by number, each with the concepts holding their rules. */
  names?: { adr: string; concepts: string[] }[];
  /** An added ADR's alternatives, or those a changed ADR gained since the base. */
  alternatives?: { line: number; text: string }[];
  /** Ranked candidate concepts for a new rule (question 223). */
  concepts?: string[];
  suggested?: Suggested;
  /** A changed ADR changed outside its units or in its front matter: each citing rule's `decided` ref, or its `proposed` one (questions 199 and 234). */
  cite?: Record<string, string>;
  commits: string[];
}

export type UnitItem = {
  item: 'unit';
  adr: string;
  unit: string;
  kind: string;
  acceptance?: true;
  suggested?: Suggested;
  concepts?: string[];
  commits: string[];
} & Body;

export type OutsideItem = {
  item: 'outside';
  adr: string;
  what: string;
  kind: string;
  acceptance?: true;
  commits: string[];
} & Partial<Body>;

export type FrontMatterItem = { item: 'frontMatter'; adr: string; commits: string[] } & Body;

/** One old and new ref (ADR 0013, decision 7), with every event that has the old one. */
export interface RepointItem extends Pick<Repoint, 'ref' | 'to' | 'deleted'> {
  item: 'repoint';
  /** Each rule's events to change, by their index in its `events`, from 0. */
  events: Record<string, number[]>;
}

export type WorkItem = AdrItem | UnitItem | OutsideItem | FrontMatterItem | RepointItem;

/** A changed ADR as the work list reads it. */
export interface WorkAdr {
  /** The path from the repo root. */
  file: string;
  number: string;
  change: 'added' | 'changed' | 'removed';
  changes: {
    units: {
      name: string;
      kind: string;
      acceptance?: true;
      textAtBase: string | null;
      textNow: string | null;
    }[];
    outside: { what: string; kind: string; acceptance?: true }[];
  };
  /** The ids its changed units name or are cited by, as `rules` lists them. */
  ruleIds: string[];
  /** Its front matter, status and date lines aside, at the base and now; `null` where it has none. */
  frontMatter: { base: string | null; now: string | null } | null;
  base: string | undefined;
  head: string | undefined;
  /** An added ADR's alternatives, or those a changed ADR gained. */
  alternatives: { line: number; text: string }[];
}

export interface WorkContext {
  adrDir: string;
  names: AdrNames;
  /** Rules as parsed JSON, in registry order. */
  rules: object[];
  links: RuleLinks;
  facts: WorkFacts;
  /** Every ADR file in the working tree, by path from the repo root. */
  filesNow: string[];
  /** The link keys of unchanged bare refs whose file at the base left its path, by `eventAt`. */
  keysAt?: ReadonlyMap<string, string[]>;
}

export interface Work {
  /** The rule ids in scope in full, in order: the listed rules first. */
  full: string[];
  /** The rule ids in scope in short form, none of them in `full`. */
  compact: string[];
  /** The commits the items name, by short sha. */
  commits: Record<string, ListedCommit>;
  items: WorkItem[];
}

/** The length of a short sha. */
const SHORT = 12;

const SUGGESTED: Record<string, Suggested> = {
  changed: 'amended',
  reworded: 'clarified or none',
  removed: 'withdrawn or superseded',
};

const unique = <T>(xs: Iterable<T>): T[] => [...new Set(xs)];

/** A line that opens with `# `. */
const TITLE = /^# .*$/m;
const digitless = (t: string): string => t.replace(/\d+/g, '');

/** The title: the first line that opens with `# ` after the front matter, with where it starts. */
function titleOf(text: string): { at: number; line: string } | undefined {
  const lines = text.split('\n');
  const close =
    lines[0]?.replace(/\r$/, '') === '---'
      ? lines.findIndex((l, i) => i > 0 && l.replace(/\r$/, '') === '---')
      : -1;
  const from = close > 0 ? lines.slice(0, close + 1).join('\n').length + 1 : 0;
  const m = TITLE.exec(text.slice(from));
  return m === null ? undefined : { at: from + m.index, line: m[0] };
}

/**
 * Whether an ADR git reads as renamed changed beyond its move (question 240): its text at
 * the base against the new file's now, with the new title in place of the old when the two
 * differ only in their digits. It moved only when every change is `cosmetic`, none touches
 * the status or an acceptance line, and its front matter is the same, as the early stop reads
 * a changed ADR.
 */
export function movedOnly(base: string, now: string, names: AdrNames): boolean {
  const was = titleOf(base);
  const is = titleOf(now);
  const text =
    was !== undefined && is !== undefined && digitless(was.line) === digitless(is.line)
      ? now.slice(0, is.at) + was.line + now.slice(is.at + is.line.length)
      : now;
  const d = diffAdr(base, text, names);
  return (
    frontMatterRest(base, names) === frontMatterRest(text, names) &&
    [...d.units, ...d.outside].every((c) => c.kind === 'cosmetic' && !c.acceptance) &&
    d.outside.every((c) => c.what !== 'status')
  );
}

/** "ADR 12", "ADR-0012", "ADR #12", "ADR0012". */
const ADR_NAMED = /\bADR[-_ ]?#?\s?(\d+)\b/gi;
/** A Markdown link's target path, without its anchor. */
const LINK = /\]\(\s*<?([^)\s#>]+)/g;

/** The work list for the changed ADRs, in the order given, then the repoint items. */
export function workList(adrs: WorkAdr[], ctx: WorkContext): Work {
  const { links, facts } = ctx;
  const order = new Map<string, number>();
  const byId = new Map<string, object>();
  ctx.rules.forEach((r, i) => {
    const id: unknown = Reflect.get(r, 'id');
    if (typeof id === 'string' && !order.has(id)) {
      order.set(id, i);
      byId.set(id, r);
    }
  });
  const known = (ids: Iterable<string>): string[] =>
    unique([...ids].flatMap((n) => links.idOf.get(n) ?? [])).filter((id) => byId.has(id));
  const inOrder = (ids: Iterable<string>): string[] =>
    [...ids].toSorted((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const rel = (path: string): string => path.slice(ctx.adrDir.length + 1);

  /** The rules with an event citing any heading of the ADR, by its number or its file's name. */
  function citing(path: string, number: string): string[] {
    const keys = new Set([String(Number(number)), adrStem(rel(path))]);
    const out = new Set<string>();
    for (const [key, ids] of links.citing)
      if (keys.has(key.slice(0, key.indexOf('#')))) for (const id of ids) out.add(id);
    return inOrder(out);
  }

  const conceptRank = new Map(facts.conventions.concepts.map((c, i) => [c.id, i]));
  /** The concepts holding the rules, most rules first, then in the registry's concept order. */
  function ranked(ids: Iterable<string>): string[] {
    const count = new Map<string, number>();
    for (const id of ids) {
      const c = facts.conceptOf.get(id);
      if (c !== undefined) count.set(c, (count.get(c) ?? 0) + 1);
    }
    return [...count]
      .toSorted(
        ([a, x], [b, y]) =>
          y - x ||
          (conceptRank.get(a) ?? Infinity) - (conceptRank.get(b) ?? Infinity) ||
          a.localeCompare(b),
      )
      .map(([c]) => c);
  }

  const nowByNumber = ctx.filesNow.map((p) => ({
    path: p,
    number: adrFileNumber(rel(p), ctx.names.files),
  }));
  const nowNumber = (path: string): string =>
    nowByNumber.find((f) => f.path === path)?.number ?? '';
  /** The ADR files now that an added ADR's text names by number, in the order it names them. */
  function named(a: WorkAdr): string[] {
    const text = a.head ?? '';
    const found: { at: number; number: string }[] = [];
    for (const m of text.matchAll(ADR_NAMED)) found.push({ at: m.index, number: m[1]! });
    for (const m of text.matchAll(LINK)) {
      const parts = m[1]!.split('/');
      const last = parts.at(-1) === 'README.md' ? parts.slice(-2).join('/') : (parts.at(-1) ?? '');
      const n = adrFileNumber(last, ctx.names.files);
      if (n !== undefined) found.push({ at: m.index, number: n });
    }
    return unique(
      found
        .toSorted((x, y) => x.at - y.at)
        .flatMap(({ number }) =>
          nowByNumber
            .filter((f) => f.path !== a.file && f.number !== undefined && sameAdr(f.number, number))
            .map((f) => f.path),
        ),
    );
  }

  // An ADR git reads as renamed that changed nothing else, both its files: the keys a ref
  // to it may have, by its number or its file's name on either side (question 240).
  const moved = new Map<string, Set<string>>();
  for (const [from, to] of facts.renames) {
    const was = adrs.find((a) => a.file === from && a.change === 'removed');
    const is = adrs.find((a) => a.file === to && a.change === 'added');
    if (was?.base === undefined || is?.head === undefined) continue;
    if (!movedOnly(was.base, is.head, ctx.names)) continue;
    const keys = new Set(
      [was, is].flatMap((a) => [String(Number(a.number)), adrStem(rel(a.file))]),
    );
    moved.set(from, keys).set(to, keys);
  }
  const repointedEvents = new Set(facts.repoints.map((r) => eventAt(r.rule, r.event.index)));
  /** A rule with an event citing the moved ADR, each such event with a repoint item. */
  function repointOnly(id: string, keys: Set<string>): boolean {
    const events: unknown = Reflect.get(byId.get(id) ?? {}, 'events');
    let cites = false;
    for (const [i, e] of (Array.isArray(events) ? (events as unknown[]) : []).entries()) {
      const hit = eventKeys(id, i, e, ctx.keysAt).some((k) => keys.has(k.slice(0, k.indexOf('#'))));
      if (!hit) continue;
      if (!repointedEvents.has(eventAt(id, i))) return false;
      cites = true;
    }
    return cites;
  }

  // Scope (question 215), then the top-level lists it fills. A rule leaves `rules` when an
  // ADR only moved and repoint items carry every ref to it (question 240).
  const scopes = adrs.map((a) => {
    const listed = known(a.ruleIds);
    const cites = citing(a.file, a.number);
    const keys = moved.get(a.file);
    const all = a.change === 'removed' ? unique([...listed, ...cites]) : listed;
    const repointed = keys === undefined ? [] : all.filter((id) => repointOnly(id, keys));
    const out = (ids: string[]) => ids.filter((id) => !repointed.includes(id));
    // A Status change on a changed ADR; an added ADR's status is part of it being added.
    const status = a.change === 'changed' && a.changes.outside.some((o) => o.what === 'status');
    if (a.change === 'removed' || status)
      return { full: out(unique([...listed, ...cites])), compact: [], repointed, cites };
    if (a.change === 'changed')
      return {
        full: listed,
        compact: cites.filter((id) => !listed.includes(id)),
        repointed,
        cites,
      };
    return { full: out(listed), compact: [], repointed, cites };
  });
  // Each item's full scope already holds its listed rules: they come first so that every
  // ADR's listed rules stand before the rules that only cite an ADR.
  const full = unique([
    ...adrs.flatMap((a, i) => known(a.ruleIds).filter((id) => !scopes[i]!.repointed.includes(id))),
    ...scopes.flatMap((s) => s.full),
  ]);
  const inFull = new Set(full);
  const compact = unique(scopes.flatMap((s) => s.compact)).filter((id) => !inFull.has(id));
  const inCompact = new Set(compact);

  const inverse = new Map([...facts.renames].map(([from, to]) => [to, from]));
  const used = new Set<string>();
  const commitsOf = (path: string): string[] => {
    const shas = facts.byFile.get(path) ?? [];
    for (const s of shas) used.add(s);
    return shas;
  };
  /** The ref of the rule's `decided` event, or of its `proposed` event when it has none (question 234). */
  const citeRef = (id: string): string | undefined => {
    const events: unknown = Reflect.get(byId.get(id) ?? {}, 'events');
    if (!Array.isArray(events)) return undefined;
    const refOf = (type: string): string | undefined => {
      for (const e of events as unknown[]) {
        if (typeof e !== 'object' || e === null) continue;
        const ref: unknown = Reflect.get(e, 'ref');
        if (Reflect.get(e, 'type') === type && typeof ref === 'string') return ref;
      }
      return undefined;
    };
    return refOf('decided') ?? refOf('proposed');
  };

  const items: WorkItem[] = [];
  adrs.forEach((a, i) => {
    const scope = scopes[i]!;
    const commits = commitsOf(a.file);
    const scoped = unique([...scope.full, ...scope.compact, ...scope.repointed]);
    const repointed = scoped.filter((id) => !inFull.has(id) && !inCompact.has(id));
    const names = a.change === 'added' ? named(a) : [];
    const concepts =
      a.change === 'added'
        ? ranked(names.flatMap((n) => citing(n, nowNumber(n))))
        : ranked(scope.cites);
    const fm = a.change === 'changed' ? a.frontMatter : null;
    const cite: Record<string, string> = {};
    // Only a changed ADR's events cite it as it stands; an added or removed ADR has none to add.
    if (a.change === 'changed' && (a.changes.outside.length > 0 || fm !== null))
      for (const id of scope.cites) {
        const ref = citeRef(id);
        if (ref !== undefined) cite[id] = ref;
      }
    const renamedFrom = a.change === 'added' ? inverse.get(a.file) : undefined;
    const renamedTo = a.change === 'removed' ? facts.renames.get(a.file) : undefined;
    items.push({
      item: 'adr',
      adr: a.file,
      change: a.change,
      rules: scoped.filter((id) => inFull.has(id)),
      candidates: scoped.filter((id) => inCompact.has(id)),
      ...(repointed.length > 0 ? { repointed } : {}),
      ...(renamedFrom === undefined ? {} : { renamedFrom }),
      ...(renamedTo === undefined ? {} : { renamedTo }),
      ...(a.change === 'added'
        ? { names: names.map((n) => ({ adr: n, concepts: ranked(citing(n, nowNumber(n))) })) }
        : {}),
      ...(a.change === 'added' || a.alternatives.length > 0
        ? { alternatives: a.alternatives }
        : {}),
      ...(a.change !== 'removed'
        ? { concepts }
        : renamedTo === undefined
          ? { suggested: SUGGESTED['removed']! }
          : {}),
      ...(Object.keys(cite).length > 0 ? { cite } : {}),
      commits,
    });
    for (const c of a.changes.units) {
      // A renamed ADR's items suggest nothing: its repoint items say what to do (question 233).
      const suggested = renamedTo === undefined ? SUGGESTED[c.kind] : undefined;
      const body: Body =
        c.kind === 'added'
          ? { text: c.textNow ?? '' }
          : c.kind === 'removed'
            ? { text: c.textAtBase ?? '' }
            : { diff: lineDiff(c.textAtBase ?? '', c.textNow ?? '') };
      items.push({
        item: 'unit',
        adr: a.file,
        unit: c.name,
        kind: c.kind,
        ...(c.acceptance ? { acceptance: true } : {}),
        ...body,
        ...(suggested === undefined ? {} : { suggested }),
        ...(c.kind === 'added' || c.kind === 'changed' ? { concepts } : {}),
        commits,
      });
    }
    const atBase = outsideTexts(a.base, ctx.names);
    const now = outsideTexts(a.head, ctx.names);
    for (const o of a.changes.outside) {
      const [x, y] =
        o.what === 'status'
          ? [atBase.status, now.status]
          : o.what === 'date'
            ? [atBase.date, now.date]
            : [atBase.parts.get(o.what) ?? '', now.parts.get(o.what) ?? ''];
      items.push({
        item: 'outside',
        adr: a.file,
        what: o.what,
        kind: o.kind,
        ...(o.acceptance ? { acceptance: true } : {}),
        ...bodyOf(x, y),
        commits,
      });
    }
    if (fm !== null)
      items.push({
        item: 'frontMatter',
        adr: a.file,
        ...(fm.base !== null && fm.now !== null
          ? { diff: lineDiff(fm.base, fm.now) }
          : { text: fm.now ?? fm.base ?? '' }),
        commits,
      });
  });
  items.push(...repointItems(facts.repoints));

  return {
    full,
    compact,
    commits: Object.fromEntries(
      [...facts.commits].flatMap(([sha, c]) => (used.has(sha) ? [[sha, listedCommit(c)]] : [])),
    ),
    items,
  };
}

/** One item for each old and new ref, in the order first met, with its rules and their events. */
function repointItems(repoints: Repoint[]): RepointItem[] {
  const out = new Map<string, RepointItem>();
  for (const { rule, event, ref, to, deleted } of repoints) {
    const key = JSON.stringify([ref, to, deleted]);
    const item = out.get(key) ?? { item: 'repoint', ref, to, deleted, events: {} };
    out.set(key, item);
    (item.events[rule] ??= []).push(event.index);
  }
  return [...out.values()];
}

/** A diff of a part on both sides, its text on one side, or nothing when both are empty. */
function bodyOf(x: string, y: string): Body | Record<string, never> {
  if (x !== '' && y !== '') return { diff: lineDiff(x, y) };
  if (x !== '' || y !== '') return { text: y || x };
  return {};
}

// --- Local git ------------------------------------------------------------------------

/** The commits since `base`, newest first, with the files each touched, by short sha. */
export function commitsSince(
  git: Git,
  base: string,
): { commits: Map<string, Commit>; byFile: Map<string, string[]> } {
  const commits = new Map<string, Commit>();
  const byFile = new Map<string, string[]>();
  const out = git.run([
    'log',
    '--no-renames',
    '--name-only',
    '--date=short',
    '--format=%x00%H%x09%ad%x09%s',
    `${base}..HEAD`,
  ]);
  for (const chunk of (out ?? '').split('\0').slice(1)) {
    const [head = '', ...rest] = chunk.split('\n');
    const [full = '', date = '', ...subject] = head.split('\t');
    const sha = full.slice(0, SHORT);
    const files = rest.filter((f) => f !== '');
    const title = subject.join('\t');
    const pr = [...title.matchAll(/\(#(\d+)\)/g)].at(-1)?.[1];
    commits.set(sha, { date, subject: title, pr: pr === undefined ? null : `#${pr}`, files });
    for (const f of files) byFile.set(f, [...(byFile.get(f) ?? []), sha]);
  }
  return { commits, byFile };
}

/**
 * The ADR files under `dir` git reads as renamed to ADR files between `base` and the
 * working tree, old path to new. A rename from or to a file that isn't an ADR file reads
 * as a deletion and an addition (question 235).
 */
export function renamesSince(git: Git, base: string, dir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of git.run(['diff', '-M', '--name-status', base, '--', dir])?.split('\n') ?? []) {
    const [status, from, to] = line.split('\t');
    if (!status?.startsWith('R') || !from || !to) continue;
    if (adrFileIn(from, dir) !== undefined && adrFileIn(to, dir) !== undefined) out.set(from, to);
  }
  return out;
}

/**
 * The next minor after the highest `vX.Y.Z` or `X.Y.Z` tag merged into HEAD, by version, not
 * by date, prereleases left out; `0.1.0` with none.
 */
export function targetPlaceholder(git: Git): string {
  const versions = (git.run(['tag', '--merged', 'HEAD'])?.split('\n') ?? [])
    .map((t) => /^v?(\d+\.\d+\.\d+)$/.exec(t.trim())?.[1])
    .filter((v) => v !== undefined);
  const latest = versions.toSorted(compareVersions).at(-1);
  if (latest === undefined) return '0.1.0';
  const [major = 0, minor = 0] = latest.split('.').map(Number);
  return `${major}.${minor + 1}.0`;
}

// --- Printing ---------------------------------------------------------------------------

/** The top-level lists printed one element a line (question 230). */
const ONE_A_LINE = new Set(['rules', 'candidates', 'adrs', 'work']);

/**
 * `triage --json --changed` one item a line (question 230): the top-level keys one a
 * line, and each element of `rules`, `candidates`, `adrs` and `work`, and each `commits`
 * entry, on a line of its own with no indentation.
 */
export function printOneItemALine(t: object): string {
  const members = Object.entries(t)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]: [string, unknown]) => {
      const key = JSON.stringify(k);
      if (ONE_A_LINE.has(k) && Array.isArray(v) && v.length > 0)
        return `${key}:[\n${(v as unknown[]).map((e) => JSON.stringify(e)).join(',\n')}\n]`;
      if (k === 'commits' && typeof v === 'object' && v !== null && Object.keys(v).length > 0)
        return `${key}:{\n${Object.entries(v)
          .map(([sha, c]) => `${JSON.stringify(sha)}:${JSON.stringify(c)}`)
          .join(',\n')}\n}`;
      return `${key}:${JSON.stringify(v)}`;
    });
  return `{\n${members.join(',\n')}\n}\n`;
}
