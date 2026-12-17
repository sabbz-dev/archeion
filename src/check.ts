// `archeion check` (ADR 0002, decision 9): fails when the registry could
// quietly be wrong: a malformed rule, a ref to an ADR or source heading that
// doesn't exist, a `Rules:` line naming an unknown rule, a target already reached, or a
// README out of date. It reads only files in the repo, and is meant for CI.
//
// ADRs below `rulesLinesFrom` are checked on their `Rules:` lines only once they
// have some; an ADR ref from a rule is always checked.
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { adrStem, adrsNamed } from './adr.ts';
import { gitIn } from './git.ts';
import { type Moved, numberReused, readRefsAtBase } from './at-base.ts';
import { ruleLinks, unitMismatches } from './links.ts';
import { baseCommit, eventAt } from './pairing.ts';
import { renderReadme, workspaceTheme } from './build.ts';
import { cfg, FORMAT_VERSION, fromRulesLines, readText, type Workspace } from './config.ts';
import { CHECK_IDS, type CheckId, type IdInfo, waitsForFormat } from './ids.ts';
import { THEME_FILE, themeProblemId } from './theme.ts';
import {
  type Adr,
  type AdrHistory,
  type GoneAdr,
  lastFileOf,
  adrDir,
  compareVersions,
  conceptsFile,
  EVENT_TYPES,
  isVersion,
  keywordsFile,
  NO_HISTORY,
  packagesVersion,
  parseRef,
  type Problem,
  type Ref,
  readmePath,
  readAdrs,
  readRegistry,
  readSources,
  sourceProblems,
  type Sources,
  REF_KINDS,
  rulesDir,
  rulesLinesFrom,
  type Registry,
  STATUSES,
  CLOSES,
  OPENS,
} from './registry.ts';

export interface CheckInput {
  reg: Registry;
  adrs: Map<string, Adr>;
  /** The config's source documents; none when left out. */
  sources?: Sources;
  /** Problems found before the registry is read: source folders, the theme. */
  sourceProblems?: Problem[];
  /** Whether a repo-relative path exists. */
  exists: (path: string) => boolean;
  /** The rules folder's README.md as on disk, `undefined` when it's missing. */
  readme: string | undefined;
  /** The packages' shared version, for decision 13's guard; `undefined` skips it. */
  version: string | undefined;
  /** Deleted ADR files from git history, for refs that name no ADR at HEAD; none when left out. */
  history?: AdrHistory;
  /** Unchanged bare refs whose file at the base left its path, by `eventAt`; none when left out. */
  moved?: ReadonlyMap<string, Moved>;
  /** The registry's format version (ADR 0011, decision 2); this version's when left out. */
  formatVersion?: number;
  /** The id table, for tests of a check from a later format; src/ids.ts when left out. */
  ids?: Readonly<Record<string, IdInfo>>;
}

export const RULE_ID = /^([a-z][a-z0-9]*)\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  list.some((x) => x === v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
/** A rule's id, for a problem about it; `undefined` when it has none. */
const ruleOf = (r: Record<string, unknown>): string | undefined =>
  isStr(r['id']) ? r['id'] : undefined;

export const RULE_FIELDS = new Set([
  'id',
  'statement',
  'status',
  'experimental',
  'repo',
  'values',
  'knob',
  'errors',
  'code',
  'since',
  'target',
  'related',
  'supersededBy',
  'aliases',
  'keywords',
  'events',
]);
export const EVENT_FIELDS = new Set(['type', 'date', 'ref', 'why', 'prev', 'corrects']);
/** The events after which a ref to a deleted ADR holds (ADR 0003, amended 2026-12-06). */
const CLOSING = ['withdrawn', 'superseded', 'removed'] as const;
// CLOSES and OPENS (registry.ts) are the events that set a rule's status: the last of
// them decides whether it still holds, so a `clarified` appended after a close leaves it closed.
/** The statuses of a rule that no longer holds, and the one each closing event asks for. */
export const CLOSED_STATUSES = ['withdrawn', 'rejected', 'superseded'] as const;
export const STATUS_FOR: Record<(typeof CLOSES)[number], (typeof CLOSED_STATUSES)[number]> = {
  removed: 'withdrawn',
  withdrawn: 'withdrawn',
  superseded: 'superseded',
  rejected: 'rejected',
};
/** A `corrects` value: the type and date of the past event a `corrected` event replaces. */
export const CORRECTS = /^([a-z]+) (\d{4}-\d{2}-\d{2})$/;

/** `adr/<the file's name>#anchor`, for a hint. */
const fileRef = (a: Adr, anchor: string) => `adr/${adrStem(a.file)}#${anchor}`;

/** Where a gone ADR left its path: the commit, or the working tree. */
const whenOf = (g: GoneAdr) =>
  g.deletedIn === undefined ? 'the working tree' : g.deletedIn.slice(0, 7);

/** A problem with its id, before it has a file. */
const say = (id: CheckId, message: string) => ({ id, message });

/**
 * What's wrong with an ADR ref, or `undefined`. A ref that names no ADR at HEAD
 * resolves through git history when the file was deleted, and holds there only
 * before a closing event (`closes`); a moved file needs the ref repointed.
 */
function adrRefProblem(
  raw: string,
  ref: Extract<Ref, { kind: 'adr' }>,
  adrs: Map<string, Adr>,
  history: AdrHistory,
  closes: () => boolean,
): { id: CheckId; message: string } | undefined {
  const at = `ref "${raw}"`;
  const named = adrsNamed(adrs, ref);
  const old = named.length === 0 ? adrsNamed(history.gone, ref) : [];
  const found: Adr[] = named.length > 0 ? named : old;
  const [adr, ...more] = found;
  if (!adr) {
    const none =
      ref.file === undefined
        ? `${at}: no ADR ${ref.number} in ${adrDir()}`
        : `${at}: no ADR file ${ref.file} in ${adrDir()}`;
    return history.state === 'shallow'
      ? say(
          'ref.shallow-history',
          `${none}, and this clone's history is shallow, so a deleted ADR can't be looked up: fetch the full history (actions/checkout with fetch-depth: 0)`,
        )
      : say('ref.adr-missing', none);
  }
  if (more.length > 0) {
    // ADR 0003, amended 2026-12-04: a bare number two files share is ambiguous.
    // Amended 2026-12-06: the hint names the file that has the heading.
    const files = found.map((a) => a.file);
    const share = `${at}: ADR ${ref.number} is ambiguous: ${files.slice(0, -1).join(', ')} and ${files.at(-1)!} share the number`;
    const fit = found.filter((a) => a.anchors.has(ref.anchor));
    if (fit.length === 0)
      return say('ref.ambiguous', `${share}, and none has a heading #${ref.anchor}`);
    return say(
      'ref.ambiguous',
      `${share}; name the file, as ${fit.map((a) => fileRef(a, ref.anchor)).join(' or ')}`,
    );
  }
  if (named.length > 0)
    return adr.anchors.has(ref.anchor)
      ? undefined
      : say('ref.adr-missing', `${at}: no heading #${ref.anchor} in ${adr.file}`);
  const gone = history.gone.get(adr.file)!;
  // Renamed only when the renames lead to a file in the working tree; a file renamed and
  // then deleted, or moved to one that isn't an ADR file, is deleted (question 235).
  const last = lastFileOf(gone, history.gone, (rel) => adrs.has(rel));
  if (last.movedTo !== undefined) {
    const to = adrs.get(last.movedTo);
    return say(
      'ref.adr-renamed',
      `${at}: ${gone.file}${last === gone ? '' : ` was later ${last.file} and`} was renamed to ${last.movedTo} in ${whenOf(last)}: repoint the ref${to ? `, as ${fileRef(to, ref.anchor)}` : ''}`,
    );
  }
  if (!gone.anchors.has(ref.anchor))
    return say(
      'ref.adr-missing',
      `${at}: no heading #${ref.anchor} in ${gone.file} as of ${gone.pinned.slice(0, 7)}, the last commit that had it`,
    );
  if (!closes())
    return say(
      'ref.adr-deleted',
      `${at}: ${gone.file}${last === gone ? '' : ` was later ${last.file} and`} was deleted in ${whenOf(last)}. A ref to a deleted ADR holds only up to a withdrawn, superseded or removed event on the rule: add one: withdrawn or removed may cite the PR that deleted it, superseded cites the ADR that replaced it; if the ADR was renamed or renumbered, repoint the ref instead`,
    );
  return undefined;
}
export const CONCEPT_FIELDS = new Set(['id', 'prefix', 'name', 'description', 'order']);
export const KEYWORD_FIELDS = new Set(['id', 'label', 'definition', 'aliases']);
export const KEYWORD_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CONCEPT_PREFIX = /^[a-z][a-z0-9]*$/;

/** The problems `checkRules` finds; see `checkRegistry` for the notices too. */
export function checkRules(input: CheckInput): Problem[] {
  return checkRegistry(input).problems;
}

/**
 * The registry's problems, and its notices: on a registry in an older format, a problem
 * from a check of a newer format waits as a notice (ADR 0011, amended: Q145).
 */
export function checkRegistry(input: CheckInput): { problems: Problem[]; notices: string[] } {
  const { reg, adrs, exists } = input;
  const sources: Sources = input.sources ?? new Map();
  const history = input.history ?? NO_HISTORY;
  const format = input.formatVersion ?? FORMAT_VERSION;
  const table: Readonly<Record<string, IdInfo>> = input.ids ?? CHECK_IDS;
  const problems: Problem[] = [];
  const notices: string[] = [];
  const at = (id: CheckId, file: string, message: string, rule?: string) => {
    if (waitsForFormat(id, format, table))
      notices.push(
        `${file}: ${message} [${id}]: a format ${String(table[id]?.since)} check, which this format ${format} registry meets after archeion migrate`,
      );
    else problems.push(rule === undefined ? { id, file, message } : { id, file, message, rule });
  };
  for (const p of input.sourceProblems ?? []) at(p.id, p.file, p.message, p.rule);

  // Concepts.
  const prefixOf = new Map<string, string>();
  const conceptOfPrefix = new Map<string, string>();
  if (!Array.isArray(reg.concepts))
    at('concept.shape', conceptsFile(), 'must be an array of concepts');
  else
    reg.concepts.forEach((c: unknown, i) => {
      const where = `concept ${i + 1}`;
      if (!isObj(c)) {
        at('concept.shape', conceptsFile(), `${where}: must be an object`);
        return;
      }
      for (const k of Object.keys(c))
        if (!CONCEPT_FIELDS.has(k))
          at('concept.shape', conceptsFile(), `${where}: unknown field "${k}"`);
      for (const k of ['id', 'prefix', 'name', 'description'])
        if (!isStr(c[k]))
          at('concept.shape', conceptsFile(), `${where}: "${k}" must be a non-empty string`);
      if (typeof c['order'] !== 'number')
        at('concept.shape', conceptsFile(), `${where}: "order" must be a number`);
      if (!isStr(c['id']) || !isStr(c['prefix'])) return;
      if (!CONCEPT_PREFIX.test(c['prefix']))
        at(
          'concept.shape',
          conceptsFile(),
          `${c['id']}: prefix "${c['prefix']}" must be lower-case letters and digits`,
        );
      if (prefixOf.has(c['id']))
        at('concept.duplicate', conceptsFile(), `concept id "${c['id']}" is used twice`);
      if (conceptOfPrefix.has(c['prefix']))
        at('concept.duplicate', conceptsFile(), `prefix "${c['prefix']}" is used twice`);
      prefixOf.set(c['id'], c['prefix']);
      conceptOfPrefix.set(c['prefix'], c['id']);
    });
  for (const id of prefixOf.keys())
    if (!reg.files.some((f) => f.concept === id))
      at('concept.no-file', conceptsFile(), `concept "${id}" has no file ${rulesDir()}/${id}.json`);

  // The keyword vocabulary (amended 2026-11-28), optional.
  const keywordIds = new Set<string>();
  if (reg.keywords !== undefined) {
    if (isObj(reg.keywords) && 'parseError' in reg.keywords)
      at('keyword.shape', keywordsFile(), `not valid JSON: ${String(reg.keywords['parseError'])}`);
    else if (!Array.isArray(reg.keywords))
      at('keyword.shape', keywordsFile(), 'must be an array of keywords');
    else
      reg.keywords.forEach((k: unknown, i) => {
        const where = `keyword ${i + 1}`;
        if (!isObj(k)) {
          at('keyword.shape', keywordsFile(), `${where}: must be an object`);
          return;
        }
        for (const f of Object.keys(k))
          if (!KEYWORD_FIELDS.has(f))
            at('keyword.shape', keywordsFile(), `${where}: unknown field "${f}"`);
        for (const f of ['id', 'label', 'definition'])
          if (!isStr(k[f]))
            at('keyword.shape', keywordsFile(), `${where}: "${f}" must be a non-empty string`);
        if (!isStrArr(k['aliases']))
          at('keyword.shape', keywordsFile(), `${where}: "aliases" must be an array of strings`);
        if (isStr(k['id'])) {
          if (!KEYWORD_ID.test(k['id']))
            at('keyword.shape', keywordsFile(), `${where}: id must be kebab-case`);
          if (keywordIds.has(k['id']))
            at('keyword.duplicate', keywordsFile(), `keyword id "${k['id']}" is used twice`);
          keywordIds.add(k['id']);
        }
      });
  }

  // Rules, pass 1: shape, and every id and alias.
  const owner = new Map<string, string>(); // id or alias → file
  const rules: { file: string; r: Record<string, unknown> }[] = [];
  for (const f of reg.files) {
    if (!prefixOf.has(f.concept))
      at('rule.file-shape', f.path, `no concept "${f.concept}" in ${conceptsFile()}`);
    if (isObj(f.data) && 'parseError' in f.data) {
      at('rule.file-shape', f.path, `not valid JSON: ${String(f.data['parseError'])}`);
      continue;
    }
    if (!Array.isArray(f.data)) {
      at('rule.file-shape', f.path, 'must be an array of rules');
      continue;
    }
    f.data.forEach((r: unknown, i) => {
      if (!isObj(r)) {
        at('rule.shape', f.path, `rule ${i + 1}: must be an object`);
        return;
      }
      const name = isStr(r['id']) ? r['id'] : `rule ${i + 1}`;
      for (const k of Object.keys(r))
        if (!RULE_FIELDS.has(k))
          at('rule.shape', f.path, `${name}: unknown field "${k}"`, ruleOf(r));
      if (!isStr(r['id']))
        at('rule.shape', f.path, `${name}: "id" must be a non-empty string`, ruleOf(r));
      else {
        const m = RULE_ID.exec(r['id']);
        if (!m) at('rule.id', f.path, `${name}: id must be <prefix>.<kebab-case-slug>`, ruleOf(r));
        else if (!conceptOfPrefix.has(m[1]!))
          at('rule.id', f.path, `${name}: prefix "${m[1]}" isn't in ${conceptsFile()}`, ruleOf(r));
        else if (prefixOf.get(f.concept) !== m[1])
          at(
            'rule.id',
            f.path,
            `${name}: prefix "${m[1]}" belongs in ${rulesDir()}/${conceptOfPrefix.get(m[1]!)}.json`,
            ruleOf(r),
          );
      }
      if (!isStr(r['statement']))
        at('rule.shape', f.path, `${name}: "statement" must be a non-empty string`, ruleOf(r));
      if (!isOneOf(STATUSES, r['status']))
        at(
          'rule.shape',
          f.path,
          `${name}: "status" must be one of ${STATUSES.join(', ')}`,
          ruleOf(r),
        );
      for (const k of ['experimental', 'repo'])
        if (k in r && typeof r[k] !== 'boolean')
          at('rule.shape', f.path, `${name}: "${k}" must be true or false`, ruleOf(r));
      for (const k of ['values', 'errors', 'code', 'related', 'aliases', 'keywords'])
        if (k in r && !isStrArr(r[k]))
          at('rule.shape', f.path, `${name}: "${k}" must be an array of strings`, ruleOf(r));
      for (const k of ['knob', 'supersededBy'])
        if (k in r && !isStr(r[k]))
          at('rule.shape', f.path, `${name}: "${k}" must be a non-empty string`, ruleOf(r));
      for (const k of ['since', 'target'])
        if (k in r && !(isStr(r[k]) && isVersion(r[k])))
          at('rule.shape', f.path, `${name}: "${k}" must be a version like 0.2.0`, ruleOf(r));
      if (!Array.isArray(r['events']) || r['events'].length === 0)
        at('rule.shape', f.path, `${name}: "events" must be a non-empty array`, ruleOf(r));
      for (const id of [r['id'], ...(isStrArr(r['aliases']) ? r['aliases'] : [])]) {
        if (!isStr(id)) continue;
        if (id !== r['id'] && !(RULE_ID.exec(id) && conceptOfPrefix.has(RULE_ID.exec(id)![1]!)))
          at('rule.id', f.path, `${name}: alias "${id}" must be <known prefix>.<slug>`, ruleOf(r));
        const prev = owner.get(id);
        if (prev !== undefined)
          at(
            'rule.duplicate-id',
            f.path,
            `${name}: "${id}" is already used${prev === f.path ? '' : ` in ${prev}`}`,
            ruleOf(r),
          );
        else owner.set(id, f.path);
      }
      rules.push({ file: f.path, r });
    });
  }
  const ids = new Set(rules.map(({ r }) => r['id']).filter(isStr));
  const known = (id: string) => owner.has(id);

  // Rules, pass 2: links, events, status, code.
  for (const { file, r } of rules) {
    const name = isStr(r['id']) ? r['id'] : '(no id)';
    if (isStrArr(r['related']))
      for (const id of r['related'])
        if (!known(id))
          at('rule.unknown-link', file, `${name}: related "${id}" doesn't exist`, ruleOf(r));
    if (isStr(r['supersededBy']) && !ids.has(r['supersededBy']))
      at(
        'rule.unknown-link',
        file,
        `${name}: supersededBy "${r['supersededBy']}" doesn't exist`,
        ruleOf(r),
      );
    if (isStrArr(r['keywords']))
      for (const k of r['keywords'])
        if (!keywordIds.has(k))
          at(
            'rule.unknown-keyword',
            file,
            `${name}: keyword "${k}" isn't in ${keywordsFile()}`,
            ruleOf(r),
          );
    if (isStrArr(r['code']))
      for (const p of r['code'])
        if (!exists(p))
          at('rule.code-path', file, `${name}: code path "${p}" doesn't exist`, ruleOf(r));

    const events = Array.isArray(r['events']) ? r['events'] : [];
    let lastDate = '';
    events.forEach((e: unknown, i) => {
      const where = `${name}, event ${i + 1}`;
      if (!isObj(e)) {
        at('event.shape', file, `${where}: must be an object`, ruleOf(r));
        return;
      }
      for (const k of Object.keys(e))
        if (!EVENT_FIELDS.has(k))
          at('event.shape', file, `${where}: unknown field "${k}"`, ruleOf(r));
      const type = e['type'];
      if (!isOneOf(EVENT_TYPES, type))
        at(
          'event.shape',
          file,
          `${where}: "type" must be one of ${EVENT_TYPES.join(', ')}`,
          ruleOf(r),
        );
      if (!(isStr(e['date']) && DATE.test(e['date'])))
        at('event.shape', file, `${where}: "date" must be YYYY-MM-DD`, ruleOf(r));
      else {
        if (e['date'] < lastDate)
          at('event.order', file, `${where}: events must be oldest first`, ruleOf(r));
        lastDate = e['date'];
      }
      if (!isStr(e['why']))
        at('event.shape', file, `${where}: "why" must be a non-empty string`, ruleOf(r));
      if ('prev' in e && !isStr(e['prev']))
        at('event.shape', file, `${where}: "prev" must be a non-empty string`, ruleOf(r));
      if ((type === 'clarified' || type === 'amended') && !isStr(e['prev']))
        at(
          'event.shape',
          file,
          `${where}: a ${type} event needs "prev", the wording or behaviour before it`,
          ruleOf(r),
        );
      if ('corrects' in e) {
        const m = isStr(e['corrects']) ? CORRECTS.exec(e['corrects']) : null;
        if (type !== 'corrected')
          at('event.shape', file, `${where}: only a corrected event has "corrects"`, ruleOf(r));
        else if (!m || !isOneOf(EVENT_TYPES, m[1]))
          at(
            'event.shape',
            file,
            `${where}: "corrects" must be the type and date of the event it replaces, such as "decided 2026-11-27"`,
            ruleOf(r),
          );
      }
      if (!isStr(e['ref'])) {
        at('event.ref-form', file, `${where}: "ref" must be a non-empty string`, ruleOf(r));
        return;
      }
      const ref = parseRef(e['ref']);
      if (!ref) {
        at(
          'event.ref-form',
          file,
          `${where}: ref "${e['ref']}" must be adr/NNNN#heading-anchor, adr/<file name>#heading-anchor, <source>/<name>#heading-anchor, #N, repo#N or vX.Y.Z`,
          ruleOf(r),
        );
        return;
      }
      if (isOneOf(EVENT_TYPES, type) && !REF_KINDS[type].includes(ref.kind))
        at(
          'event.ref-form',
          file,
          `${where}: a ${type} event's ref must be ${REF_KINDS[type].join(' or ')}, not ${ref.kind}`,
          ruleOf(r),
        );
      if (ref.kind === 'adr') {
        // ADR 0003, amended 2026-12-16: an unchanged bare ref means the file it meant at the base.
        const moved = isStr(r['id']) ? input.moved?.get(eventAt(r['id'], i)) : undefined;
        const msg =
          (moved && numberReused(moved, adrs)) ??
          adrRefProblem(e['ref'], ref, adrs, history, () =>
            events.slice(i).some((x) => isObj(x) && isOneOf(CLOSING, x['type'])),
          );
        if (msg) at(msg.id, file, `${where}: ${msg.message}`, ruleOf(r));
      }
      if (ref.kind === 'source') {
        const dir = cfg().sources[ref.source];
        const doc = sources.get(ref.source)?.get(ref.name);
        const kinds = Object.keys(cfg().sources);
        if (dir === undefined)
          at(
            'ref.source',
            file,
            `${where}: ref "${e['ref']}": "${ref.source}" isn't a source kind in archeion.json${kinds.length > 0 ? ` (${kinds.join(', ')})` : ''}`,
            ruleOf(r),
          );
        else if (!doc)
          at(
            'ref.source',
            file,
            `${where}: ref "${e['ref']}": no ${ref.source} "${ref.name}" in ${dir}`,
            ruleOf(r),
          );
        else if (!doc.anchors.has(ref.anchor))
          at(
            'ref.source',
            file,
            `${where}: ref "${e['ref']}": no heading #${ref.anchor} in ${doc.file}`,
            ruleOf(r),
          );
      }
    });

    const has = (t: string) => events.some((e) => isObj(e) && e['type'] === t);
    const status = r['status'];
    if (r['repo'] === true) {
      // Amended 2026-11-27: a repo rule has no versions; its built event puts it in force.
      for (const k of ['since', 'target'])
        if (k in r) at('rule.repo-rule', file, `${name}: a repo rule has no "${k}"`, ruleOf(r));
      if (has('shipped'))
        at('rule.repo-rule', file, `${name}: a repo rule has no shipped event`, ruleOf(r));
      if (status === 'active' && !has('built'))
        at('rule.repo-rule', file, `${name}: an active repo rule needs a built event`, ruleOf(r));
    } else {
      if (status === 'active') {
        if (!isStr(r['since']))
          at('rule.status-fields', file, `${name}: an active rule needs "since"`, ruleOf(r));
        if (!has('shipped'))
          at(
            'rule.status-fields',
            file,
            `${name}: an active rule needs a shipped event`,
            ruleOf(r),
          );
      }
      // ADR 0003, amended 2026-11-29: a proposal may have no version yet.
      if (status === 'decided' && !isStr(r['target']))
        at('rule.status-fields', file, `${name}: a decided rule needs "target"`, ruleOf(r));
      if (status !== 'decided' && status !== 'proposed' && 'target' in r)
        at(
          'rule.status-fields',
          file,
          `${name}: only a decided or proposed rule has "target"`,
          ruleOf(r),
        );
    }
    // A rule withdrawn after it shipped closes on a removed event (amended 2026-12-07).
    if (status === 'withdrawn' && !has('withdrawn') && !has('removed'))
      at(
        'rule.status-fields',
        file,
        `${name}: a withdrawn rule needs a withdrawn or removed event`,
        ruleOf(r),
      );
    for (const s of ['rejected', 'superseded'] as const)
      if (status === s && !has(s))
        at('rule.status-fields', file, `${name}: a ${s} rule needs a ${s} event`, ruleOf(r));
    // The last status-setting event decides: closed, then the status is closed too;
    // and a closed rule isn't closed the same way again without reopening it in between.
    const setting = events.filter(
      (e): e is Record<string, unknown> =>
        isObj(e) && (isOneOf(CLOSES, e['type']) || isOneOf(OPENS, e['type'])),
    );
    const label = (e: Record<string, unknown>) =>
      `${String(e['type'])}${isStr(e['date']) ? ` ${e['date']}` : ''}`;
    // Two different closes in a row record two facts (the decision withdrawn, then the
    // code removed; superseded, then removed), so only a repeat of the same one fails.
    setting.forEach((e, i) => {
      const prev = setting[i - 1];
      if (prev && isOneOf(CLOSES, e['type']) && prev['type'] === e['type'])
        at(
          'event.repeated-close',
          file,
          `${name}: the ${label(e)} event closes a rule the ${label(prev)} event already closed: drop it, with a corrected event whose "corrects" is "${label(e)}" when it was already merged, or add a reopened event between them`,
          ruleOf(r),
        );
    });
    const last = setting.at(-1);
    if (last && isOneOf(CLOSES, last['type']) && !isOneOf(CLOSED_STATUSES, status)) {
      const want = STATUS_FOR[last['type']];
      at(
        'rule.closed-status',
        file,
        `${name}: its last status-setting event, ${label(last)}, says the rule no longer holds, but its status is "${String(status)}": set "status" to "${want}"${want === 'superseded' ? ' with "supersededBy"' : ''}, or add a reopened event if it holds again`,
        ruleOf(r),
      );
    }
    if (status === 'superseded' && !isStr(r['supersededBy']))
      at('rule.status-fields', file, `${name}: a superseded rule needs "supersededBy"`, ruleOf(r));
    if (status !== 'superseded' && 'supersededBy' in r)
      at(
        'rule.status-fields',
        file,
        `${name}: only a superseded rule has "supersededBy"`,
        ruleOf(r),
      );
    // Decision 13: a version PR runs rules:ship, so no rule waits on a version already reached.
    if (
      (status === 'decided' || status === 'proposed') &&
      isStr(r['target']) &&
      input.version !== undefined &&
      isVersion(r['target']) &&
      compareVersions(input.version, r['target']) >= 0
    )
      at(
        'rule.target-reached',
        file,
        `${name}: target ${r['target']} is reached (packages are at ${input.version}): run archeion ship ${r['target']}`,
        ruleOf(r),
      );
  }

  // ADRs from 0026 on: every decision and amendment has a `Rules:` line.
  for (const adr of adrs.values())
    if (fromRulesLines(adr.number, rulesLinesFrom()))
      for (const u of adr.unruled)
        at('unit.rules-line-missing', `${adrDir()}/${adr.file}`, `${u} has no Rules: line`);

  // ADRs with `Rules:` lines.
  for (const adr of adrs.values())
    for (const id of adr.rulesIds)
      if (!known(id))
        at(
          'unit.unknown-rule',
          `${adrDir()}/${adr.file}`,
          `Rules: line names "${id}", which isn't in ${rulesDir()}`,
        );

  // ADR 0009 decision 4: for each heading unit of a counted ADR, the ids on its
  // `Rules:` line and the rules whose events cite its anchor are the same set.
  // A line marked `(bears on)` names a rule no event of which needs to cite it.
  const links = ruleLinks(rules.map(({ r }) => r));
  for (const adr of adrs.values()) {
    if (!fromRulesLines(adr.number, rulesLinesFrom()) && adr.rulesIds.length === 0) continue;
    const file = `${adrDir()}/${adr.file}`;
    for (const u of adr.units)
      for (const m of unitMismatches(links, adr, u)) at('unit.mismatch', file, m.message);
  }

  // The generated README, only once the registry itself is sound.
  if (problems.length === 0) {
    const want = renderReadme(reg, adrs, sources, history.gone);
    if (input.readme !== want)
      at('readme.out-of-date', readmePath(), `out of date: run archeion build`);
  }
  return { problems, notices };
}

/**
 * `archeion check`: the registry, its ADR refs and the README; returns the problems and
 * notices. Bare ADR refs the base already had resolve at the base pairing uses, or at
 * the merge base of `base` and HEAD.
 */
export function runCheck(
  ws: Workspace,
  opts: { base?: string } = {},
): { problems: Problem[]; notices: string[] } {
  const root = ws.repoRoot;
  const readmeAbs = join(root, readmePath());
  const themeFile = relative(root, join(ws.home, THEME_FILE)).split('\\').join('/');
  const themeProblems = workspaceTheme(ws).problems.map((message) => ({
    id: themeProblemId(message),
    file: themeFile,
    message,
  }));
  const reg = readRegistry(root);
  const adrs = readAdrs(root);
  const git = gitIn(root);
  const atBase = readRefsAtBase(git, baseCommit(ws, git, opts.base), reg, adrs);
  const found = checkRegistry({
    reg,
    adrs,
    history: atBase.history,
    moved: atBase.moved,
    sources: readSources(root),
    sourceProblems: sourceProblems(root),
    exists: (p) => existsSync(join(root, p)),
    readme: existsSync(readmeAbs) ? readText(readmeAbs) : undefined,
    version: packagesVersion(root),
    formatVersion: ws.config.formatVersion,
  });
  return { problems: [...themeProblems, ...found.problems], notices: found.notices };
}

/** `archeion check --json` (ADR 0011, amended: Q142); stable under the CLI deprecation rule. */
export interface CheckJson {
  version: 1;
  problems: { id: CheckId; file: string; message: string; rule?: string }[];
  notices: { message: string }[];
  /** The commit `--record` wrote to state.json. */
  recorded?: string;
}
