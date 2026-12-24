// Pairing ADR changes with registry changes (ADR 0007): since a base commit,
// a counted ADR that changed needs a change under rules/, and no rule id or
// alias disappears. The base is `state.commit` in state.json (or its date when
// a squash or rebase removed it), or the merge base of `--base <rev>` and HEAD.
// `--record` moves `state.commit` to HEAD once every check passes.
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromRulesLines, homeRel, readText, type Workspace } from './config.ts';
import { changedBetween, commitOf, filesAt, type Git, showAt } from './git.ts';
import {
  type AdrNames,
  type AdrTarget,
  adrFileNumber,
  diffAdr,
  namesAdr,
  readRulesLines,
} from './adr.ts';
import { adrDir, NOT_RULE_FILES, parseRef, type Problem, rulesDir } from './registry.ts';

/** The file in the Archeion folder that holds the base commit (ADR 0002, decision 4). */
export const STATE_FILE = 'state.json';

export interface State {
  commit?: string;
  /** The commit's date (ISO 8601), so the base can be found by date once the commit is gone. */
  date?: string;
}

/** A file's text at the base and at HEAD, `undefined` where it doesn't exist. */
export type ReadPair = (path: string) => { base: string | undefined; head: string | undefined };

export interface PairInput {
  /** Paths that differ between the base and HEAD, relative to the repo root. */
  changed: string[];
  adrDir: string;
  /** The `adr` key from archeion.json. */
  adrNames: AdrNames;
  rulesDir: string;
  rulesLinesFrom: string;
  /** The rules files at the base and at HEAD. */
  baseRuleFiles: string[];
  headRuleFiles: string[];
  read: ReadPair;
  /** `--no-rules`: a counted ADR may change with no registry change. */
  noRules: boolean;
  /** `--rules-moved`: rule ids may disappear. */
  rulesMoved: boolean;
  /** How the base is shown in messages. */
  baseName: string;
}

/** Every id and alias in a rules file's text; nothing when it doesn't parse. */
export function idsIn(text: string | undefined): string[] {
  if (text === undefined) return [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const list: unknown[] = data;
  const out: string[] = [];
  for (const r of list) {
    if (typeof r !== 'object' || r === null) continue;
    const id: unknown = Reflect.get(r, 'id');
    const aliases: unknown = Reflect.get(r, 'aliases');
    if (typeof id === 'string') out.push(id);
    if (Array.isArray(aliases))
      for (const a of aliases as unknown[]) if (typeof a === 'string') out.push(a);
  }
  return out;
}

/** Whether `path` is a rules file in `dir`: JSON, and not concepts, keywords or a schema. */
export function isRuleFile(path: string, dir: string): boolean {
  if (!path.startsWith(`${dir}/`)) return false;
  const name = path.slice(dir.length + 1);
  return !name.includes('/') && name.endsWith('.json') && !NOT_RULE_FILES.has(name);
}

/** Decisions 3 to 5: the pairing problems between the base and HEAD. */
export function pairProblems(input: PairInput): Problem[] {
  return pairing(input).problems;
}

/** Each rule's JSON at the base and at HEAD, by id and by alias, and the ADRs each cites at HEAD. */
interface RulesContext {
  base: Map<string, string>;
  head: Map<string, string>;
  cites: Map<string, AdrTarget[]>;
}

export function rulesIn(text: string | undefined): Record<string, unknown>[] {
  if (text === undefined) return [];
  try {
    const data: unknown = JSON.parse(text);
    return Array.isArray(data)
      ? data.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
      : [];
  } catch {
    return [];
  }
}

function rulesContext(input: PairInput): RulesContext {
  const at = (files: string[], side: 'base' | 'head') => {
    const out = new Map<string, string>();
    for (const p of files)
      for (const r of rulesIn(input.read(p)[side])) {
        const json = JSON.stringify(r);
        const aliases: unknown = r['aliases'];
        const names: unknown[] = [
          r['id'],
          ...(Array.isArray(aliases) ? (aliases as unknown[]) : []),
        ];
        for (const n of names) if (typeof n === 'string') out.set(n, json);
      }
    return out;
  };
  const cites = new Map<string, AdrTarget[]>();
  for (const p of input.headRuleFiles)
    for (const r of rulesIn(input.read(p).head)) {
      if (typeof r['id'] !== 'string' || !Array.isArray(r['events'])) continue;
      const list: AdrTarget[] = [];
      for (const e of r['events'] as unknown[]) {
        const raw: unknown =
          typeof e === 'object' && e !== null ? Reflect.get(e, 'ref') : undefined;
        const ref = typeof raw === 'string' ? parseRef(raw) : undefined;
        if (ref?.kind === 'adr') list.push(ref);
      }
      cites.set(r['id'], list);
    }
  return { base: at(input.baseRuleFiles, 'base'), head: at(input.headRuleFiles, 'head'), cites };
}

const VERB: Record<string, string> = {
  added: 'was added',
  removed: 'was removed',
  reworded: 'was reworded',
  changed: 'changed',
};

/**
 * ADR 0007, amended 2026-12-02: each unit that changed other than cosmetically
 * needs a change to a rule on its `Rules:` line, or a new id there; a unit
 * with no line needs any change under rules/; an ending status needs a change
 * to a rule that cites the ADR.
 */
function pairAdr(
  p: string,
  input: PairInput,
  ctx: RulesContext,
  touchesRules: boolean,
): { problems: Problem[]; note?: string } {
  const { base, head } = input.read(p);
  const diff = diffAdr(base, head, input.adrNames);
  const since = `since ${input.baseName}`;
  const changed = (id: string) => ctx.base.get(id) !== ctx.head.get(id);
  const problems: Problem[] = [];
  const real = diff.units.filter((u) => u.kind !== 'cosmetic');
  for (const u of real) {
    const ids = [...new Set([...u.rulesBefore, ...u.rulesAfter])];
    const verb = VERB[u.kind] ?? u.kind;
    if (ids.length === 0) {
      if (!touchesRules)
        problems.push({
          id: 'pairing.unpaired',
          file: p,
          message: `${u.name} ${verb} ${since}, but ${input.rulesDir}/ didn't: update the rules it adds or changes, or pass --no-rules if the edit changes no fact`,
        });
      continue;
    }
    const newId = u.rulesAfter.some((id) => !u.rulesBefore.includes(id));
    if (!newId && !ids.some(changed))
      problems.push({
        id: 'pairing.unpaired',
        file: p,
        message: `${u.name} ${verb} ${since}, but no rule on its Rules: line changed (${ids.join(', ')}): update the rule it changes, add the id of a rule it now decides, or pass --no-rules if the edit changes no fact`,
      });
  }
  const rel = p.slice(input.adrDir.length + 1);
  const n = adrFileNumber(rel, input.adrNames.files);
  if (diff.outside.some((o) => o.kind === 'status')) {
    const citing = [...ctx.cites].filter(([, list]) =>
      list.some((x) => n !== undefined && namesAdr(x, { number: n, file: rel })),
    );
    if (!citing.some(([id]) => changed(id)))
      problems.push({
        id: 'pairing.status-ended',
        file: p,
        message: `its status ended ${since}, but no rule citing ADR ${n ?? ''} changed: mark the rules it decided superseded, withdrawn or rejected, or pass --no-rules if no rule holds it`,
      });
  }
  if (problems.length > 0 || real.length > 0) return { problems };
  const outside = diff.outside.filter((o) => o.kind !== 'cosmetic').map((o) => o.what);
  const note =
    outside.length > 0
      ? `${p}: changed outside its units only (${outside.join(', ')}) ${since}; no rule change needed`
      : `${p}: changed only cosmetically ${since}; no rule change needed`;
  return { problems: [], note };
}

/** The pairing problems, and a note for each counted ADR it let through with no rule change. */
export function pairing(input: PairInput): { problems: Problem[]; notes: string[] } {
  const { read } = input;
  const problems: Problem[] = [];
  const notes: string[] = [];
  const prefix = `${input.adrDir}/`;

  // Decision 3: which ADR changes count.
  const counted = input.changed.filter((p) => {
    if (!p.startsWith(prefix)) return false;
    const n = adrFileNumber(p.slice(prefix.length), input.adrNames.files);
    if (n === undefined) return false;
    if (fromRulesLines(n, input.rulesLinesFrom)) return true;
    const { base, head } = read(p);
    return readRulesLines(base ?? '').length > 0 || readRulesLines(head ?? '').length > 0;
  });
  const touchesRules = input.changed.some((p) => p.startsWith(`${input.rulesDir}/`));
  if (!input.noRules && counted.length > 0) {
    const ctx = rulesContext(input);
    for (const p of counted) {
      const { problems: found, note } = pairAdr(p, input, ctx, touchesRules);
      problems.push(...found);
      if (note) notes.push(note);
    }
  }

  // Decision 4: no id or alias disappears.
  const before = new Set(input.baseRuleFiles.flatMap((p) => idsIn(read(p).base)));
  const after = new Set(input.headRuleFiles.flatMap((p) => idsIn(read(p).head)));
  const gone = [...before].filter((id) => !after.has(id));
  gone.sort();
  if (gone.length > 0 && !input.rulesMoved)
    problems.push({
      id: 'pairing.ids-removed',
      file: input.rulesDir,
      message: `rule ids removed since ${input.baseName}: ${gone.join(', ')}. A rule that stops holding changes status, and a renamed one keeps its old id in "aliases"; pass --rules-moved only when rules moved to another registry`,
    });

  // Amended 2026-12-06: past events are append-only.
  problems.push(...rewrittenEvents(input));
  return { problems, notes };
}

/** An event's type and date, `decided 2026-11-27`, or `undefined` when it lacks either. */
function eventKey(e: unknown): string | undefined {
  if (typeof e !== 'object' || e === null) return undefined;
  const type: unknown = Reflect.get(e, 'type');
  const date: unknown = Reflect.get(e, 'date');
  return typeof type === 'string' && typeof date === 'string' ? `${type} ${date}` : undefined;
}

/**
 * ADR 0007, amended 2026-12-06: every event a rule had at the base is still
 * on it at HEAD, with the same type and date; its ref, why and prev may change.
 * Each `corrected` event's `corrects` excuses one past event of that type and
 * date. Rules are matched by id or alias; a rule gone from HEAD is decision 4's.
 */
function rewrittenEvents(input: PairInput): Problem[] {
  const head = byIdOrAlias(
    input.headRuleFiles.flatMap((p) => rulesIn(input.read(p).head).map((r) => ({ file: p, r }))),
  );
  const out: Problem[] = [];
  for (const p of input.baseRuleFiles)
    for (const r of rulesIn(input.read(p).base)) {
      const id = r['id'];
      const now = typeof id === 'string' ? head.get(id) : undefined;
      if (!now || !Array.isArray(r['events'])) continue;
      const left = now.events.flatMap((e) => eventKey(e) ?? []);
      const excused = now.events.flatMap((e) => {
        if (typeof e !== 'object' || e === null || Reflect.get(e, 'type') !== 'corrected')
          return [];
        const c: unknown = Reflect.get(e, 'corrects');
        return typeof c === 'string' ? [c] : [];
      });
      const missing: string[] = [];
      for (const e of r['events'] as unknown[]) {
        const key = eventKey(e);
        if (key === undefined) continue;
        const i = left.indexOf(key);
        const j = i < 0 ? excused.indexOf(key) : -1;
        if (i >= 0) left.splice(i, 1);
        else if (j >= 0) excused.splice(j, 1);
        else missing.push(key);
      }
      if (missing.length === 0) continue;
      const list = missing.map((k) => `"${k}"`).join(', ');
      out.push({
        id: 'event.rewritten',
        file: now.file,
        ...(typeof id === 'string' ? { rule: id } : {}),
        message: `${String(id)}: events are append-only, but ${list} from ${input.baseName} is no longer on the rule with that type and date. Put it back and add a new event for what changed; if it was recorded wrong, add a corrected event with "corrects": "${missing[0]!}". A deleted ADR or a changed decision isn't a correction: add a withdrawn, superseded or amended event`,
      });
    }
  return out;
}

/** HEAD's rules by id and by alias, each with its events, as rewrittenEvents matches a base rule. */
function byIdOrAlias<T extends { r: Record<string, unknown> }>(
  rules: T[],
): Map<string, T & { events: unknown[] }> {
  const out = new Map<string, T & { events: unknown[] }>();
  for (const x of rules) {
    const events: unknown[] = Array.isArray(x.r['events']) ? (x.r['events'] as unknown[]) : [];
    const aliases: unknown[] = Array.isArray(x.r['aliases']) ? (x.r['aliases'] as unknown[]) : [];
    for (const n of [x.r['id'], ...aliases])
      if (typeof n === 'string') out.set(n, { ...x, events });
  }
  return out;
}

const isRule = (r: unknown): r is Record<string, unknown> =>
  typeof r === 'object' && r !== null && !Array.isArray(r);

/** The key of a rule's event, for unchangedEvents: the rule's id and the event's place. */
export const eventAt = (rule: string, index: number): string => `${rule}\u0000${index}`;

/**
 * The events of HEAD's rules that the base already had with the same ref (ADR 0003,
 * amended 2026-12-16), by eventAt. Matched as event.rewritten matches: the rule by
 * its id or an alias, and the event by its type and date, plus the ref string. A
 * HEAD event matches an unused base event of the rule, so two that share a type and
 * a date need no tie-break; any other event is new or edited since the base.
 */
export function unchangedEvents(baseRules: unknown[], headRules: unknown[]): Set<string> {
  const head = byIdOrAlias(headRules.filter(isRule).map((r) => ({ r })));
  // Each HEAD rule's pool of base events, `<type> <date> <ref>`; a rule a HEAD rule
  // took in by alias adds its events too.
  const pools = new Map<Record<string, unknown>, string[]>();
  for (const r of baseRules.filter(isRule)) {
    const id = r['id'];
    const now = typeof id === 'string' ? head.get(id) : undefined;
    if (!now || !Array.isArray(r['events'])) continue;
    const pool = pools.get(now.r) ?? [];
    for (const e of r['events'] as unknown[]) {
      const key = refKey(e);
      if (key !== undefined) pool.push(key);
    }
    pools.set(now.r, pool);
  }
  const out = new Set<string>();
  for (const [r, pool] of pools) {
    const id = r['id'];
    if (typeof id !== 'string' || !Array.isArray(r['events'])) continue;
    (r['events'] as unknown[]).forEach((e, i) => {
      const key = refKey(e);
      const at = key === undefined ? -1 : pool.indexOf(key);
      if (at < 0) return;
      pool.splice(at, 1);
      out.add(eventAt(id, i));
    });
  }
  return out;
}

/** An event's type, date and ref, or `undefined` when it lacks one. */
function refKey(e: unknown): string | undefined {
  const key = eventKey(e);
  const ref: unknown = typeof e === 'object' && e !== null ? Reflect.get(e, 'ref') : undefined;
  return key !== undefined && typeof ref === 'string' ? `${key} ${ref}` : undefined;
}

// --- The base -------------------------------------------------------------------

export type Base =
  | { kind: 'commit'; commit: string; name: string; note?: string }
  | { kind: 'skip'; note: string }
  | { kind: 'problem'; problem: Problem };

const SHALLOW_HINT =
  'fetch the full history (actions/checkout with fetch-depth: 0), or pass --base <rev>';

/** Decisions 2 and 7: the commit to pair against. */
export function findBase(git: Git, state: State, stateFile: string, baseFlag?: string): Base {
  if (baseFlag !== undefined) {
    const mb = git.run(['merge-base', baseFlag, 'HEAD'])?.trim();
    if (!mb)
      return {
        kind: 'problem',
        problem: {
          id: 'state.base-missing',
          file: stateFile,
          message: `--base ${baseFlag}: no merge base with HEAD; fetch the full history (actions/checkout with fetch-depth: 0)`,
        },
      };
    return { kind: 'commit', commit: mb, name: `the merge base of ${baseFlag} and HEAD` };
  }
  if (!state.commit)
    return {
      kind: 'skip',
      note: `pairing skipped: ${stateFile} has no commit; run archeion check --record to set one`,
    };
  const short = state.commit.slice(0, 7);
  const found = commitOf(git, state.commit);
  if (found) return { kind: 'commit', commit: found, name: short };
  if (!state.date)
    return {
      kind: 'problem',
      problem: {
        id: 'state.base-missing',
        file: stateFile,
        message: `commit ${short} isn't in this clone and ${stateFile} has no date to fall back on: ${SHALLOW_HINT}`,
      },
    };
  const byDate = git.run(['rev-list', '-1', '--first-parent', `--before=${state.date}`, 'HEAD']);
  const commit = byDate?.trim();
  if (!commit)
    return {
      kind: 'problem',
      problem: {
        id: 'state.base-missing',
        file: stateFile,
        message: `commit ${short} isn't in this clone, and no commit on HEAD's history is from ${state.date} or earlier: ${SHALLOW_HINT}`,
      },
    };
  return {
    kind: 'commit',
    commit,
    name: `${commit.slice(0, 7)} (by date)`,
    note: `commit ${short} in ${stateFile} isn't in this repo's history (a squash or rebase?): pairing against the last commit from ${state.date} or earlier, ${commit.slice(0, 7)}`,
  };
}

// --- On disk ----------------------------------------------------------------------

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** state.json as written, or `undefined` when it's missing. */
export function stateJson(home: string): unknown {
  const path = join(home, STATE_FILE);
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readText(path));
  } catch (e) {
    throw new Error(`${STATE_FILE}: isn't JSON: ${e instanceof Error ? e.message : String(e)}`, {
      cause: e,
    });
  }
}

/** state.json in the Archeion folder; empty when it's missing. */
export function readState(home: string): State {
  const raw = stateJson(home);
  if (raw === undefined) return {};
  if (!isRec(raw)) throw new Error(`${STATE_FILE}: must be an object`);
  const out: State = {};
  if (typeof raw['commit'] === 'string' && raw['commit']) out.commit = raw['commit'];
  if (typeof raw['date'] === 'string' && raw['date']) out.date = raw['date'];
  return out;
}

export interface PairOptions {
  base?: string;
  noRules?: boolean;
  rulesMoved?: boolean;
}

export interface PairResult {
  problems: Problem[];
  notes: string[];
}

/**
 * The commit pairing compares against, or `undefined` when there is none: not a git
 * repo, no commit yet, no commit in state.json, or a base that can't be found (the
 * pairing reports those).
 */
export function baseCommit(ws: Workspace, git: Git, base?: string): string | undefined {
  const stateFile = homeRel() === '.' ? STATE_FILE : `${homeRel()}/${STATE_FILE}`;
  if (git.run(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true') return undefined;
  if (!commitOf(git, 'HEAD')) return undefined;
  const found = findBase(git, readState(ws.home), stateFile, base);
  return found.kind === 'commit' ? found.commit : undefined;
}

/** The pairing for the workspace's repo (ADR 0007). */
export function runPairing(ws: Workspace, git: Git, opts: PairOptions = {}): PairResult {
  const stateFile = homeRel() === '.' ? STATE_FILE : `${homeRel()}/${STATE_FILE}`;
  if (git.run(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true')
    return { problems: [], notes: ['pairing skipped: not in a git repo'] };
  const head = commitOf(git, 'HEAD');
  if (!head) return { problems: [], notes: ['pairing skipped: no commit yet'] };
  const base = findBase(git, readState(ws.home), stateFile, opts.base);
  if (base.kind === 'skip')
    return { problems: [], notes: [`${base.note} (no base: nothing compared)`] };
  if (base.kind === 'problem') return { problems: [base.problem], notes: [] };
  const changed = changedBetween(git, base.commit, head) ?? [];
  // Amended 2026-12-07: say what was compared, so a pass with nothing to compare shows.
  const short = base.commit.slice(0, 7);
  const adrChanges = changed.filter((p) => p.startsWith(`${adrDir()}/`)).length;
  const compared = `paired against ${base.name.startsWith(short) ? base.name : `${base.name} (${short})`}: ${adrChanges} ADR file(s) changed since`;
  const dir = rulesDir();
  const ruleFiles = (rev: string) => filesAt(git, rev, dir).filter((p) => isRuleFile(p, dir));
  const { problems, notes } = pairing({
    changed,
    adrDir: adrDir(),
    adrNames: ws.config.adr,
    rulesDir: dir,
    rulesLinesFrom: ws.config.rulesLinesFrom,
    baseRuleFiles: ruleFiles(base.commit),
    headRuleFiles: ruleFiles(head),
    read: (p) => ({ base: showAt(git, base.commit, p), head: showAt(git, head, p) }),
    noRules: opts.noRules === true,
    rulesMoved: opts.rulesMoved === true,
    baseName: base.name,
  });
  return { problems, notes: [...(base.note ? [base.note] : []), compared, ...notes] };
}

/** Decision 6: writes HEAD and its date to state.json; returns the commit, or `undefined` with no commit. */
export function recordState(ws: Workspace, git: Git): string | undefined {
  const head = commitOf(git, 'HEAD');
  if (!head) return undefined;
  const date = git.run(['log', '-1', '--format=%cI', head])?.trim();
  const state: State = { commit: head, ...(date ? { date } : {}) };
  writeFileSync(join(ws.home, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
  return head;
}
