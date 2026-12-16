// The rules registry (ADR 0026): its types, and reading it and the ADRs from
// disk. check.ts, build.ts, ship.ts and pr.ts share this module; none of it
// needs a dependency.
import { existsSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import {
  adrFileNumber,
  adrsNamed,
  readAdr,
  readAnchors,
  readRulesLines,
  type Unit,
  unruledOf,
} from './adr.ts';
import { cfg, homeRel, readText, toLf } from './config.ts';
import type { CheckId } from './ids.ts';

// Paths relative to the repo root, read from the current workspace.
/** The registry folder: `rules/` in the Archeion folder. */
export const rulesDir = (): string => (homeRel() === '.' ? 'rules' : `${homeRel()}/rules`);
/** The ADR folder, from the config. */
export const adrDir = (): string => cfg().adrDir;
/**
 * A repo path's name in the ADR folder when it's an ADR file as readAdrs finds them:
 * named as `fmt.adr-files` says, in the folder or as `<n>-<name>/README.md` one down.
 * `undefined` otherwise, so a rename to any other file reads as a deletion (ADR 0003,
 * amended 2026-12-16, Q235).
 */
export function adrFileIn(path: string, dir: string = adrDir()): string | undefined {
  if (!path.startsWith(`${dir}/`)) return undefined;
  const rel = path.slice(dir.length + 1);
  if (!rel.endsWith('.md') || rel.split('/').length > 2) return undefined;
  return adrFileNumber(rel, cfg().adr.files) === undefined ? undefined : rel;
}
export const readmePath = (): string => `${rulesDir()}/README.md`;
export const conceptsFile = (): string => `${rulesDir()}/concepts.json`;
export const keywordsFile = (): string => `${rulesDir()}/keywords.json`;
/** Files in the rules folder that hold no rules. */
export const NOT_RULE_FILES: Set<string> = new Set([
  'concepts.json',
  'schema.json',
  'keywords.json',
]);

/** Decision 5. */
export const STATUSES = [
  'active',
  'decided',
  'proposed',
  'withdrawn',
  'rejected',
  'superseded',
] as const;
export type Status = (typeof STATUSES)[number];

/** Decision 6. */
export const EVENT_TYPES = [
  'proposed',
  'decided',
  'clarified',
  'amended',
  'built',
  'shipped',
  'corrected',
  'reopened',
  'removed',
  'rejected',
  'withdrawn',
  'superseded',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** The kind of `ref` each event type takes (decision 6's table). */
export const REF_KINDS: Record<EventType, readonly RefKind[]> = {
  proposed: ['adr', 'source', 'issue'],
  decided: ['adr', 'source'],
  clarified: ['adr', 'source'],
  amended: ['adr', 'source'],
  built: ['issue'],
  shipped: ['tag'],
  // ADR 0003, amended 2026-12-07: a correction may cite the PR that makes it.
  corrected: ['adr', 'source', 'issue'],
  reopened: ['issue'],
  // ADR 0003, amended 2026-12-06: the PR that deleted an ADR or removed a feature.
  removed: ['adr', 'source', 'issue'],
  rejected: ['adr', 'source'],
  withdrawn: ['adr', 'source', 'issue'],
  superseded: ['adr', 'source'],
};

export interface RuleEvent {
  type: EventType;
  date: string;
  ref: string;
  why: string;
  prev?: string;
  /** On a `corrected` event: the past event it replaces, as `<type> <YYYY-MM-DD>` (amended 2026-12-06). */
  corrects?: string;
}

export interface Rule {
  id: string;
  statement: string;
  status: Status;
  experimental?: boolean;
  /** About how the repo works, not the packages: active from its `built` event, no versions (amended 2026-11-27). */
  repo?: boolean;
  values?: string[];
  knob?: string;
  errors?: string[];
  code?: string[];
  since?: string;
  target?: string;
  related?: string[];
  supersededBy?: string;
  aliases?: string[];
  /** Ids from the keyword vocabulary (amended 2026-11-28). */
  keywords?: string[];
  events: RuleEvent[];
}

/** One entry of the keyword vocabulary in `keywords.json` (amended 2026-11-28). */
export interface Keyword {
  id: string;
  label: string;
  definition: string;
  aliases: string[];
}

export interface Concept {
  id: string;
  prefix: string;
  name: string;
  description: string;
  order: number;
}

/** One concept file as read, before validation. */
export interface RuleFile {
  /** Repo-relative path, for messages. */
  path: string;
  /** The concept id the file is named for. */
  concept: string;
  /** Parsed JSON; validated by check.ts. */
  data: unknown;
}

export interface Registry {
  concepts: unknown;
  files: RuleFile[];
  /** `keywords.json`, parsed; `undefined` when the file is missing. */
  keywords?: unknown;
}

/** An ADR file: its number, file name, text, heading anchors and `Rules:` ids. */
export interface Adr {
  number: string;
  file: string;
  anchors: Map<string, string>;
  rulesIds: string[];
  /** Decisions and amendments with no `Rules:` line (decision 11 holds ADR 0026 on to them). */
  unruled: string[];
  /** Its decision units and amendments (ADR 0009). */
  units: Unit[];
}

/**
 * An ADR file deleted from the ADR folder, as it was at the last commit that had
 * it (ADR 0003, amended 2026-12-06).
 */
export interface GoneAdr extends Adr {
  /** The last commit that had the file. */
  pinned: string;
  /** The commit that deleted it; none while the deletion isn't committed. */
  deletedIn?: string;
  /** Its new path in the ADR folder, when git saw that commit rename it. */
  movedTo?: string;
}

/**
 * Where a gone ADR's renames lead (ADR 0003, amended 2026-12-16, question 235): followed
 * through `gone` while the file it moved to isn't `present`. The result has `movedTo` when
 * the ADR still has a file there; with none, the ADR was deleted, as the result's file.
 */
export function lastFileOf(
  g: GoneAdr,
  gone: ReadonlyMap<string, GoneAdr>,
  present: (rel: string) => boolean,
): GoneAdr {
  const seen = new Set([g.file]);
  let last = g;
  while (last.movedTo !== undefined && !present(last.movedTo) && !seen.has(last.movedTo)) {
    const next = gone.get(last.movedTo);
    if (next === undefined) break;
    seen.add(next.file);
    last = next;
  }
  return last;
}

/** Deleted ADR files, by file, and how far back the clone's history goes. */
export interface AdrHistory {
  /** `full`: history searched; `shallow`: searched, but the clone's history is cut; `none`: not searched. */
  state: 'full' | 'shallow' | 'none';
  gone: Map<string, GoneAdr>;
}
export const NO_HISTORY: AdrHistory = { state: 'none', gone: new Map() };

/** From this ADR on, every decision and amendment has a `Rules:` line from the start (decision 11). */
export const rulesLinesFrom = (): string => cfg().rulesLinesFrom;

export interface Problem {
  /** The check's stable id (src/ids.ts). */
  id: CheckId;
  file: string;
  message: string;
  /** The rule it's about, when it's about one. */
  rule?: string;
}

// --- Refs ---------------------------------------------------------------------

export type RefKind = 'adr' | 'source' | 'issue' | 'tag';
export type Ref =
  | { kind: 'adr'; number: string; file?: string; anchor: string }
  | { kind: 'source'; source: string; name: string; anchor: string }
  | { kind: 'issue'; owner?: string; repo?: string; number: number }
  | { kind: 'tag'; tag: string };

/** A version: `0.2.0` or `1.0.0-next.1` (decision 13). */
export const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * Each ref form's pattern, shared by `parseRef` and the JSON Schemas (ADR 0011,
 * decision 4). Where two forms overlap, `parseRef` takes the first that matches: an
 * anchor of digits only reads as an issue before it reads as a source heading.
 */
export const REF_FORMS = {
  /** `adr/0007#anchor`. */
  adrNumber: /^adr\/(\d+)#([a-z0-9_-]+)$/,
  /** `adr/0007-bus-worker-supervision#anchor`: the file's name, which holds its number. */
  adrFile: /^adr\/(?=[\w.-]*\d)([A-Za-z0-9][\w.-]*)#([a-z0-9_-]+)$/,
  /** `#390`, `web#285` or `owner/repo#483`. */
  issue: /^(?:(?:([A-Za-z0-9][\w.-]*)\/)?([A-Za-z0-9][\w.-]*))?#(\d+)$/,
  /** `v0.1.0` or `0.1.0`. */
  tag: /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/,
  /** `rfc/0001#anchor`: a kind from `sources`, never `adr`. */
  source: /^(?!adr\/)([a-z][a-z0-9-]*)\/([A-Za-z0-9][\w.-]*)#([a-z0-9_-]+)$/,
} as const satisfies Record<string, RegExp>;

/** The ref forms of each kind. */
export const REF_KIND_FORMS: Record<RefKind, readonly RegExp[]> = {
  adr: [REF_FORMS.adrNumber, REF_FORMS.adrFile],
  source: [REF_FORMS.source],
  issue: [REF_FORMS.issue],
  tag: [REF_FORMS.tag],
};

/**
 * The ref forms:
 * - `adr/0007#1-supervise-the-bus-like-an-isolate` (an ADR and a heading in it; the
 *   anchor is required, amended 2026-11-27), or `adr/0007-bus-worker-supervision#…`,
 *   naming the file without `.md`, for ADRs that share a number (amended 2026-12-04);
 * - `#390`, `web#285` or `isoloop/isoloop#483` (a PR or an issue, in this repo,
 *   another repo of the same owner, or any repo; GitHub serves both under one number);
 * - `v0.1.0` or `0.1.0` (a release tag, as the repo names its tags; amended 2026-12-06);
 * - `rfc/0001#kernel-config` (a heading in a source document, ADR 0003 amended
 *   2026-11-29: the kind is a key of the config's `sources`, the name the file's
 *   leading number or its name without `.md`). An anchor of digits only reads as
 *   a PR in another repo, which comes first.
 */
export function parseRef(ref: string): Ref | undefined {
  let m = REF_FORMS.adrNumber.exec(ref);
  if (m) return { kind: 'adr', number: m[1]!, anchor: m[2]! };
  m = REF_FORMS.adrFile.exec(ref);
  if (m) return { kind: 'adr', number: /\d+/.exec(m[1]!)![0], file: m[1]!, anchor: m[2]! };
  m = REF_FORMS.issue.exec(ref);
  if (m) {
    const number = Number(m[3]);
    if (m[1]) return { kind: 'issue', owner: m[1], repo: m[2]!, number };
    return m[2] ? { kind: 'issue', repo: m[2], number } : { kind: 'issue', number };
  }
  if (REF_FORMS.tag.test(ref)) return { kind: 'tag', tag: ref };
  m = REF_FORMS.source.exec(ref);
  if (m) return { kind: 'source', source: m[1]!, name: m[2]!, anchor: m[3]! };
  return undefined;
}

/** Where a ref points, for the board (absolute) or the README (`relativeAdr`: from the rules folder). */
export function refUrl(
  ref: Ref,
  adrs: Map<string, Adr>,
  relativeAdr: boolean,
  sources: Sources = new Map(),
  gone: Map<string, GoneAdr> = new Map(),
): string | undefined {
  const { owner, repo } = cfg().github;
  const gh = owner && repo ? `https://github.com/${owner}` : undefined;
  if (ref.kind === 'source') {
    const doc = sources.get(ref.source)?.get(ref.name);
    const dir = cfg().sources[ref.source];
    if (!doc || dir === undefined) return undefined;
    if (relativeAdr) return `${posix.relative(rulesDir(), dir)}/${doc.file}#${ref.anchor}`;
    return gh ? `${gh}/${repo}/blob/main/${dir}/${doc.file}#${ref.anchor}` : undefined;
  }
  if (ref.kind === 'adr') {
    const [adr, ...more] = adrsNamed(adrs, ref);
    if (!adr) {
      // A deleted ADR links to the last commit that had it, on the page only:
      // the committed README would name a commit a squash merge replaces.
      const [old, ...others] = adrsNamed(gone, ref);
      const renamed =
        old !== undefined && lastFileOf(old, gone, (rel) => adrs.has(rel)).movedTo !== undefined;
      if (!old || others.length > 0 || renamed || relativeAdr || !gh) return undefined;
      return `${gh}/${repo}/blob/${old.pinned}/${adrDir()}/${old.file}#${ref.anchor}`;
    }
    if (more.length > 0) return undefined;
    let base: string;
    if (relativeAdr) base = `${posix.relative(rulesDir(), adrDir())}/${adr.file}`;
    else if (gh) base = `${gh}/${repo}/blob/main/${adrDir()}/${adr.file}`;
    else return undefined;
    return ref.anchor ? `${base}#${ref.anchor}` : base;
  }
  if (ref.kind === 'issue' && ref.owner)
    return `https://github.com/${ref.owner}/${ref.repo}/issues/${ref.number}`;
  if (!gh) return undefined;
  if (ref.kind === 'issue') return `${gh}/${ref.repo ?? repo}/issues/${ref.number}`;
  return `${gh}/${repo}/releases/tag/${ref.tag}`;
}

/**
 * A short label: `ADR 0007 · 1. Supervise the bus like an isolate`, `rfc 0001 · Kernel config`,
 * `#390`, `v0.1.0`; a deleted ADR's says so: `ADR 0006 (deleted) · Heading`.
 */
export function refLabel(
  ref: Ref,
  adrs: Map<string, Adr>,
  sources: Sources = new Map(),
  gone: Map<string, GoneAdr> = new Map(),
): string {
  if (ref.kind === 'source') {
    const heading = sources.get(ref.source)?.get(ref.name)?.anchors.get(ref.anchor);
    return heading ? `${ref.source} ${ref.name} · ${heading}` : `${ref.source} ${ref.name}`;
  }
  if (ref.kind === 'adr') {
    const named = adrsNamed(adrs, ref);
    const old = named.length === 0 ? adrsNamed(gone, ref) : [];
    const one = named.length === 1 ? named[0] : old.length === 1 ? old[0] : undefined;
    const heading = one?.anchors.get(ref.anchor);
    const name = `ADR ${ref.number}${old.length === 1 ? ' (deleted)' : ''}`;
    return heading ? `${name} · ${heading}` : name;
  }
  if (ref.kind === 'issue')
    return `${ref.owner ? `${ref.owner}/` : ''}${ref.repo ?? ''}#${ref.number}`;
  return ref.tag;
}

// --- ADRs ---------------------------------------------------------------------

/** An ADR from its path relative to the ADR folder, or `undefined` when the path isn't an ADR. */
export function parseAdr(file: string, md: string): Adr | undefined {
  const number = adrFileNumber(file, cfg().adr.files);
  if (number === undefined) return undefined;
  const text = toLf(md);
  const { units } = readAdr(text, cfg().adr);
  return {
    number,
    file,
    anchors: readAnchors(text),
    rulesIds: readRulesLines(text),
    unruled: unruledOf(units),
    units,
  };
}

/** The ADRs in the ADR folder, keyed by file, in number order. */
export function readAdrs(root: string): Map<string, Adr> {
  const out = new Map<string, Adr>();
  const dir = join(root, adrDir());
  if (!existsSync(dir)) return out;
  // The ADR folder's files, and those one folder down for `<n>-<name>/README.md`.
  const files: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true }))
    if (e.isFile()) files.push(e.name);
    else if (e.isDirectory())
      for (const f of readdirSync(join(dir, e.name), { withFileTypes: true }))
        if (f.isFile()) files.push(`${e.name}/${f.name}`);
  const adrs = files
    .filter((f) => f.endsWith('.md'))
    .flatMap((f) => parseAdr(f, readText(join(dir, f))) ?? []);
  adrs.sort((a, b) => Number(a.number) - Number(b.number) || a.file.localeCompare(b.file));
  // Keyed by file: two ADRs may share a number (amended 2026-12-04).
  for (const adr of adrs) out.set(adr.file, adr);
  return out;
}

// --- Source documents (ADR 0003, amended 2026-11-29) -------------------------

/** A document in one of the config's `sources` folders. */
export interface SourceDoc {
  /** Its leading number when it has one, otherwise its file name without `.md`. */
  name: string;
  file: string;
  anchors: Map<string, string>;
}
/** Kind → name → document. */
export type Sources = Map<string, Map<string, SourceDoc>>;

/** The name a source ref uses for a file: `0001-threaded-runtime.md` → `0001`, `m4-plan.md` → `m4-plan`. */
export function sourceName(file: string): string | undefined {
  if (!file.endsWith('.md')) return undefined;
  return /^(\d+)-.+\.md$/.exec(file)?.[1] ?? file.slice(0, -'.md'.length);
}

/**
 * Every Markdown file in each source folder, by kind and name. Source documents
 * take no `Rules:` lines, so only their headings are read. A missing folder or
 * two files with one name are reported by sourceProblems; the first file wins.
 */
export function readSources(root: string): Sources {
  const out: Sources = new Map();
  for (const [kind, dir] of Object.entries(cfg().sources)) {
    const docs = new Map<string, SourceDoc>();
    out.set(kind, docs);
    const abs = join(root, dir);
    if (!existsSync(abs)) continue;
    const files = readdirSync(abs);
    files.sort();
    for (const file of files) {
      const name = sourceName(file);
      if (name === undefined || docs.has(name)) continue;
      docs.set(name, { name, file, anchors: readAnchors(readText(join(abs, file))) });
    }
  }
  return out;
}

/** A source folder that doesn't exist, and two files a ref can't tell apart. */
export function sourceProblems(root: string): Problem[] {
  const out: Problem[] = [];
  for (const [kind, dir] of Object.entries(cfg().sources)) {
    const abs = join(root, dir);
    if (!existsSync(abs)) {
      out.push({
        id: 'source.missing-folder',
        file: dir,
        message: `the "${kind}" source folder doesn't exist`,
      });
      continue;
    }
    const seen = new Map<string, string>();
    const files = readdirSync(abs);
    files.sort();
    for (const file of files) {
      const name = sourceName(file);
      if (name === undefined) continue;
      const first = seen.get(name);
      if (first)
        out.push({
          id: 'source.duplicate-name',
          file: `${dir}/${file}`,
          message: `${kind}/${name} also names ${first}`,
        });
      else seen.set(name, file);
    }
  }
  return out;
}

// --- The registry on disk -----------------------------------------------------

export function readRegistry(root: string): Registry {
  const dir = join(root, rulesDir());
  const concepts: unknown = JSON.parse(readText(join(root, conceptsFile())));
  const files: RuleFile[] = [];
  const names = readdirSync(dir);
  names.sort();
  for (const name of names) {
    if (!name.endsWith('.json') || NOT_RULE_FILES.has(name)) continue;
    const path = `${rulesDir()}/${name}`;
    let data: unknown;
    try {
      data = JSON.parse(readText(join(root, path)));
    } catch (e) {
      data = { parseError: e instanceof Error ? e.message : String(e) };
    }
    files.push({ path, concept: name.slice(0, -'.json'.length), data });
  }
  const kwPath = join(root, keywordsFile());
  if (!existsSync(kwPath)) return { concepts, files };
  let keywords: unknown;
  try {
    keywords = JSON.parse(readText(kwPath));
  } catch (e) {
    keywords = { parseError: e instanceof Error ? e.message : String(e) };
  }
  return { concepts, files, keywords };
}

/** The vocabulary's entries that are well formed; check.ts reports the rest. */
export function keywordsOf(reg: Registry): Keyword[] {
  if (!Array.isArray(reg.keywords)) return [];
  return reg.keywords.filter(
    (k): k is Keyword =>
      isRec(k) &&
      typeof k['id'] === 'string' &&
      typeof k['label'] === 'string' &&
      typeof k['definition'] === 'string' &&
      Array.isArray(k['aliases']),
  );
}

// --- Versions -----------------------------------------------------------------

export const isVersion = (v: string): boolean => VERSION.test(v);

/** Semver order, prereleases below their release; prerelease ids compared numerically or as text. */
export function compareVersions(a: string, b: string): number {
  const [ma = '', pa] = a.split(/-(.*)/s);
  const [mb = '', pb] = b.split(/-(.*)/s);
  const na = ma.split('.').map(Number);
  const nb = mb.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (na[i] ?? 0) - (nb[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  if (pa === undefined || pb === undefined) return pa === pb ? 0 : pa === undefined ? 1 : -1;
  const xa = pa.split('.');
  const xb = pb.split('.');
  for (let i = 0; i < Math.max(xa.length, xb.length); i++) {
    const s = xa[i];
    const t = xb[i];
    if (s === undefined) return -1;
    if (t === undefined) return 1;
    const ns = /^\d+$/.test(s);
    const nt = /^\d+$/.test(t);
    if (ns && nt && Number(s) !== Number(t)) return Math.sign(Number(s) - Number(t));
    if (ns !== nt) return ns ? -1 : 1;
    if (s !== t) return s < t ? -1 : 1;
  }
  return 0;
}

/** The fixed group's version, from the public packages' manifests (undefined when they differ). */
export function packagesVersion(root: string): string | undefined {
  const versions = new Set<string>();
  if (!cfg().packagesDir) return undefined;
  const dir = join(root, cfg().packagesDir);
  if (!existsSync(dir)) return undefined;
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const manifest = join(dir, d.name, 'package.json');
    if (!existsSync(manifest)) continue;
    const pkg: unknown = JSON.parse(readText(manifest));
    if (typeof pkg !== 'object' || pkg === null) continue;
    if (Reflect.get(pkg, 'private') === true) continue;
    const v: unknown = Reflect.get(pkg, 'version');
    if (typeof v === 'string') versions.add(v);
  }
  return versions.size === 1 ? [...versions][0] : undefined;
}

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A shallow guard: check.ts validates the fields; this only keeps the readers from crashing. */
export const isRule = (v: unknown): v is Rule =>
  isRec(v) && typeof v['id'] === 'string' && Array.isArray(v['events']);

export const isConcept = (v: unknown): v is Concept =>
  isRec(v) && typeof v['id'] === 'string' && typeof v['order'] === 'number';

/** The rules in a file's data, for readers after check.ts. */
export function rulesIn(data: unknown): Rule[] {
  const list: unknown[] = Array.isArray(data) ? data : [];
  return list.filter(isRule);
}

/** Rules as checked, with their concept. */
export function rulesOf(reg: Registry): { concept: string; rule: Rule }[] {
  return reg.files.flatMap((f) => rulesIn(f.data).map((rule) => ({ concept: f.concept, rule })));
}

export function conceptsOf(reg: Registry): Concept[] {
  const list: unknown[] = Array.isArray(reg.concepts) ? reg.concepts : [];
  const out = list.filter(isConcept);
  out.sort((a, b) => a.order - b.order);
  return out;
}

/** A repo rule's `built` event: the PR that put it in force. */
export function inForce(rule: Rule): RuleEvent | undefined {
  return rule.repo ? rule.events.find((e) => e.type === 'built') : undefined;
}

/**
 * The events that set a rule's status (ADR 0003, amended 2026-12-07): the last of them
 * decides whether the rule still holds. `clarified`, `corrected` and the rest don't count.
 */
export const CLOSES = ['removed', 'withdrawn', 'superseded', 'rejected'] as const;
export const OPENS = ['reopened', 'proposed', 'decided'] as const;
const SETS_STATUS: ReadonlySet<string> = new Set([...CLOSES, ...OPENS]);

/**
 * Whether `build` labels a rule "removed" (ADR 0011, decision 6): it's `withdrawn`, and its
 * last status-setting event came after it held, after its `shipped` event or, for a repo
 * rule, its `built` one. The label is derived, never stored; the status stays `withdrawn`.
 */
export function isRemoved(rule: Rule): boolean {
  if (rule.status !== 'withdrawn') return false;
  const held = rule.events.findIndex(
    (e) => e.type === 'shipped' || (rule.repo === true && e.type === 'built'),
  );
  if (held < 0) return false;
  for (let i = rule.events.length - 1; i > held; i--) {
    const t = rule.events[i]!.type;
    if (SETS_STATUS.has(t)) return (CLOSES as readonly string[]).includes(t);
  }
  return false;
}

/** The current why (decision 3): the newest decided, amended or clarified event's. */
export function currentWhy(rule: Rule): RuleEvent | undefined {
  for (let i = rule.events.length - 1; i >= 0; i--) {
    const e = rule.events[i]!;
    if (e.type === 'decided' || e.type === 'amended' || e.type === 'clarified') return e;
  }
  return undefined;
}
