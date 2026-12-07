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
import { readAdrHistory } from './history.ts';
import { ruleLinks, unitMismatches } from './links.ts';
import { renderReadme, workspaceTheme } from './build.ts';
import { cfg, fromRulesLines, readText, type Workspace } from './config.ts';
import { THEME_FILE } from './theme.ts';
import {
  type Adr,
  type AdrHistory,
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
} from './registry.ts';

export interface CheckInput {
  reg: Registry;
  adrs: Map<string, Adr>;
  /** The config's source documents; none when left out. */
  sources?: Sources;
  /** Source folders that are missing or hold two files with one name. */
  sourceProblems?: Problem[];
  /** Whether a repo-relative path exists. */
  exists: (path: string) => boolean;
  /** The rules folder's README.md as on disk, `undefined` when it's missing. */
  readme: string | undefined;
  /** The packages' shared version, for decision 13's guard; `undefined` skips it. */
  version: string | undefined;
  /** Deleted ADR files from git history, for refs that name no ADR at HEAD; none when left out. */
  history?: AdrHistory;
}

const ID = /^([a-z][a-z0-9]*)\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  list.some((x) => x === v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);

const RULE_FIELDS = new Set([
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
const EVENT_FIELDS = new Set(['type', 'date', 'ref', 'why', 'prev', 'corrects']);
/** The events after which a ref to a deleted ADR holds (ADR 0003, amended 2026-12-06). */
const CLOSING = ['withdrawn', 'superseded', 'removed'] as const;
/**
 * The events that set a rule's status (ADR 0003, amended 2026-12-07): the last of
 * them decides whether the rule still holds. `clarified`, `corrected` and the rest
 * don't count, so one appended after a close leaves the rule closed.
 */
const CLOSES = ['removed', 'withdrawn', 'superseded', 'rejected'] as const;
const OPENS = ['reopened', 'proposed', 'decided'] as const;
/** The statuses of a rule that no longer holds, and the one each closing event asks for. */
const CLOSED_STATUSES = ['withdrawn', 'rejected', 'superseded'] as const;
const STATUS_FOR: Record<(typeof CLOSES)[number], (typeof CLOSED_STATUSES)[number]> = {
  removed: 'withdrawn',
  withdrawn: 'withdrawn',
  superseded: 'superseded',
  rejected: 'rejected',
};
/** A `corrects` value: the type and date of the past event a `corrected` event replaces. */
const CORRECTS = /^([a-z]+) (\d{4}-\d{2}-\d{2})$/;

/** `adr/<the file's name>#anchor`, for a hint. */
const fileRef = (a: Adr, anchor: string) => `adr/${adrStem(a.file)}#${anchor}`;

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
): string | undefined {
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
      ? `${none}, and this clone's history is shallow, so a deleted ADR can't be looked up: fetch the full history (actions/checkout with fetch-depth: 0)`
      : none;
  }
  if (more.length > 0) {
    // ADR 0003, amended 2026-12-04: a bare number two files share is ambiguous.
    // Amended 2026-12-06: the hint names the file that has the heading.
    const files = found.map((a) => a.file);
    const share = `${at}: ADR ${ref.number} is ambiguous: ${files.slice(0, -1).join(', ')} and ${files.at(-1)!} share the number`;
    const fit = found.filter((a) => a.anchors.has(ref.anchor));
    if (fit.length === 0) return `${share}, and none has a heading #${ref.anchor}`;
    return `${share}; name the file, as ${fit.map((a) => fileRef(a, ref.anchor)).join(' or ')}`;
  }
  if (named.length > 0)
    return adr.anchors.has(ref.anchor)
      ? undefined
      : `${at}: no heading #${ref.anchor} in ${adr.file}`;
  const gone = history.gone.get(adr.file)!;
  const when = gone.deletedIn === undefined ? 'the working tree' : gone.deletedIn.slice(0, 7);
  if (gone.movedTo !== undefined) {
    const to = adrs.get(gone.movedTo);
    return `${at}: ${gone.file} was renamed to ${gone.movedTo} in ${when}: repoint the ref${to ? `, as ${fileRef(to, ref.anchor)}` : ''}`;
  }
  if (!gone.anchors.has(ref.anchor))
    return `${at}: no heading #${ref.anchor} in ${gone.file} as of ${gone.pinned.slice(0, 7)}, the last commit that had it`;
  if (!closes())
    return `${at}: ${gone.file} was deleted in ${when}. A ref to a deleted ADR holds only up to a withdrawn, superseded or removed event on the rule: add one, citing the PR that deleted it; if the ADR was renamed or renumbered, repoint the ref instead`;
  return undefined;
}
const CONCEPT_FIELDS = new Set(['id', 'prefix', 'name', 'description', 'order']);
const KEYWORD_FIELDS = new Set(['id', 'label', 'definition', 'aliases']);
const KEYWORD_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function checkRules(input: CheckInput): Problem[] {
  const { reg, adrs, exists } = input;
  const sources: Sources = input.sources ?? new Map();
  const history = input.history ?? NO_HISTORY;
  const problems: Problem[] = [...(input.sourceProblems ?? [])];
  const at = (file: string, message: string) => problems.push({ file, message });

  // Concepts.
  const prefixOf = new Map<string, string>();
  const conceptOfPrefix = new Map<string, string>();
  if (!Array.isArray(reg.concepts)) at(conceptsFile(), 'must be an array of concepts');
  else
    reg.concepts.forEach((c: unknown, i) => {
      const where = `concept ${i + 1}`;
      if (!isObj(c)) {
        at(conceptsFile(), `${where}: must be an object`);
        return;
      }
      for (const k of Object.keys(c))
        if (!CONCEPT_FIELDS.has(k)) at(conceptsFile(), `${where}: unknown field "${k}"`);
      for (const k of ['id', 'prefix', 'name', 'description'])
        if (!isStr(c[k])) at(conceptsFile(), `${where}: "${k}" must be a non-empty string`);
      if (typeof c['order'] !== 'number') at(conceptsFile(), `${where}: "order" must be a number`);
      if (!isStr(c['id']) || !isStr(c['prefix'])) return;
      if (!/^[a-z][a-z0-9]*$/.test(c['prefix']))
        at(
          conceptsFile(),
          `${c['id']}: prefix "${c['prefix']}" must be lower-case letters and digits`,
        );
      if (prefixOf.has(c['id'])) at(conceptsFile(), `concept id "${c['id']}" is used twice`);
      if (conceptOfPrefix.has(c['prefix']))
        at(conceptsFile(), `prefix "${c['prefix']}" is used twice`);
      prefixOf.set(c['id'], c['prefix']);
      conceptOfPrefix.set(c['prefix'], c['id']);
    });
  for (const id of prefixOf.keys())
    if (!reg.files.some((f) => f.concept === id))
      at(conceptsFile(), `concept "${id}" has no file ${rulesDir()}/${id}.json`);

  // The keyword vocabulary (amended 2026-11-28), optional.
  const keywordIds = new Set<string>();
  if (reg.keywords !== undefined) {
    if (isObj(reg.keywords) && 'parseError' in reg.keywords)
      at(keywordsFile(), `not valid JSON: ${String(reg.keywords['parseError'])}`);
    else if (!Array.isArray(reg.keywords)) at(keywordsFile(), 'must be an array of keywords');
    else
      reg.keywords.forEach((k: unknown, i) => {
        const where = `keyword ${i + 1}`;
        if (!isObj(k)) {
          at(keywordsFile(), `${where}: must be an object`);
          return;
        }
        for (const f of Object.keys(k))
          if (!KEYWORD_FIELDS.has(f)) at(keywordsFile(), `${where}: unknown field "${f}"`);
        for (const f of ['id', 'label', 'definition'])
          if (!isStr(k[f])) at(keywordsFile(), `${where}: "${f}" must be a non-empty string`);
        if (!isStrArr(k['aliases']))
          at(keywordsFile(), `${where}: "aliases" must be an array of strings`);
        if (isStr(k['id'])) {
          if (!KEYWORD_ID.test(k['id'])) at(keywordsFile(), `${where}: id must be kebab-case`);
          if (keywordIds.has(k['id'])) at(keywordsFile(), `keyword id "${k['id']}" is used twice`);
          keywordIds.add(k['id']);
        }
      });
  }

  // Rules, pass 1: shape, and every id and alias.
  const owner = new Map<string, string>(); // id or alias → file
  const rules: { file: string; r: Record<string, unknown> }[] = [];
  for (const f of reg.files) {
    if (!prefixOf.has(f.concept)) at(f.path, `no concept "${f.concept}" in ${conceptsFile()}`);
    if (isObj(f.data) && 'parseError' in f.data) {
      at(f.path, `not valid JSON: ${String(f.data['parseError'])}`);
      continue;
    }
    if (!Array.isArray(f.data)) {
      at(f.path, 'must be an array of rules');
      continue;
    }
    f.data.forEach((r: unknown, i) => {
      if (!isObj(r)) {
        at(f.path, `rule ${i + 1}: must be an object`);
        return;
      }
      const name = isStr(r['id']) ? r['id'] : `rule ${i + 1}`;
      for (const k of Object.keys(r))
        if (!RULE_FIELDS.has(k)) at(f.path, `${name}: unknown field "${k}"`);
      if (!isStr(r['id'])) at(f.path, `${name}: "id" must be a non-empty string`);
      else {
        const m = ID.exec(r['id']);
        if (!m) at(f.path, `${name}: id must be <prefix>.<kebab-case-slug>`);
        else if (!conceptOfPrefix.has(m[1]!))
          at(f.path, `${name}: prefix "${m[1]}" isn't in ${conceptsFile()}`);
        else if (prefixOf.get(f.concept) !== m[1])
          at(
            f.path,
            `${name}: prefix "${m[1]}" belongs in ${rulesDir()}/${conceptOfPrefix.get(m[1]!)}.json`,
          );
      }
      if (!isStr(r['statement'])) at(f.path, `${name}: "statement" must be a non-empty string`);
      if (!isOneOf(STATUSES, r['status']))
        at(f.path, `${name}: "status" must be one of ${STATUSES.join(', ')}`);
      for (const k of ['experimental', 'repo'])
        if (k in r && typeof r[k] !== 'boolean')
          at(f.path, `${name}: "${k}" must be true or false`);
      for (const k of ['values', 'errors', 'code', 'related', 'aliases', 'keywords'])
        if (k in r && !isStrArr(r[k])) at(f.path, `${name}: "${k}" must be an array of strings`);
      for (const k of ['knob', 'supersededBy'])
        if (k in r && !isStr(r[k])) at(f.path, `${name}: "${k}" must be a non-empty string`);
      for (const k of ['since', 'target'])
        if (k in r && !(isStr(r[k]) && isVersion(r[k])))
          at(f.path, `${name}: "${k}" must be a version like 0.2.0`);
      if (!Array.isArray(r['events']) || r['events'].length === 0)
        at(f.path, `${name}: "events" must be a non-empty array`);
      for (const id of [r['id'], ...(isStrArr(r['aliases']) ? r['aliases'] : [])]) {
        if (!isStr(id)) continue;
        if (id !== r['id'] && !(ID.exec(id) && conceptOfPrefix.has(ID.exec(id)![1]!)))
          at(f.path, `${name}: alias "${id}" must be <known prefix>.<slug>`);
        const prev = owner.get(id);
        if (prev !== undefined)
          at(f.path, `${name}: "${id}" is already used${prev === f.path ? '' : ` in ${prev}`}`);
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
        if (!known(id)) at(file, `${name}: related "${id}" doesn't exist`);
    if (isStr(r['supersededBy']) && !ids.has(r['supersededBy']))
      at(file, `${name}: supersededBy "${r['supersededBy']}" doesn't exist`);
    if (isStrArr(r['keywords']))
      for (const k of r['keywords'])
        if (!keywordIds.has(k)) at(file, `${name}: keyword "${k}" isn't in ${keywordsFile()}`);
    if (isStrArr(r['code']))
      for (const p of r['code'])
        if (!exists(p)) at(file, `${name}: code path "${p}" doesn't exist`);

    const events = Array.isArray(r['events']) ? r['events'] : [];
    let lastDate = '';
    events.forEach((e: unknown, i) => {
      const where = `${name}, event ${i + 1}`;
      if (!isObj(e)) {
        at(file, `${where}: must be an object`);
        return;
      }
      for (const k of Object.keys(e))
        if (!EVENT_FIELDS.has(k)) at(file, `${where}: unknown field "${k}"`);
      const type = e['type'];
      if (!isOneOf(EVENT_TYPES, type))
        at(file, `${where}: "type" must be one of ${EVENT_TYPES.join(', ')}`);
      if (!(isStr(e['date']) && DATE.test(e['date'])))
        at(file, `${where}: "date" must be YYYY-MM-DD`);
      else {
        if (e['date'] < lastDate) at(file, `${where}: events must be oldest first`);
        lastDate = e['date'];
      }
      if (!isStr(e['why'])) at(file, `${where}: "why" must be a non-empty string`);
      if ('prev' in e && !isStr(e['prev'])) at(file, `${where}: "prev" must be a non-empty string`);
      if ((type === 'clarified' || type === 'amended') && !isStr(e['prev']))
        at(file, `${where}: a ${type} event needs "prev", the wording or behaviour before it`);
      if ('corrects' in e) {
        const m = isStr(e['corrects']) ? CORRECTS.exec(e['corrects']) : null;
        if (type !== 'corrected') at(file, `${where}: only a corrected event has "corrects"`);
        else if (!m || !isOneOf(EVENT_TYPES, m[1]))
          at(
            file,
            `${where}: "corrects" must be the type and date of the event it replaces, such as "decided 2026-11-27"`,
          );
      }
      if (!isStr(e['ref'])) {
        at(file, `${where}: "ref" must be a non-empty string`);
        return;
      }
      const ref = parseRef(e['ref']);
      if (!ref) {
        at(
          file,
          `${where}: ref "${e['ref']}" must be adr/NNNN#heading-anchor, adr/<file name>#heading-anchor, <source>/<name>#heading-anchor, #N, repo#N or vX.Y.Z`,
        );
        return;
      }
      if (isOneOf(EVENT_TYPES, type) && !REF_KINDS[type].includes(ref.kind))
        at(
          file,
          `${where}: a ${type} event's ref must be ${REF_KINDS[type].join(' or ')}, not ${ref.kind}`,
        );
      if (ref.kind === 'adr') {
        const msg = adrRefProblem(e['ref'], ref, adrs, history, () =>
          events.slice(i).some((x) => isObj(x) && isOneOf(CLOSING, x['type'])),
        );
        if (msg) at(file, `${where}: ${msg}`);
      }
      if (ref.kind === 'source') {
        const dir = cfg().sources[ref.source];
        const doc = sources.get(ref.source)?.get(ref.name);
        const kinds = Object.keys(cfg().sources);
        if (dir === undefined)
          at(
            file,
            `${where}: ref "${e['ref']}": "${ref.source}" isn't a source kind in archeion.json${kinds.length > 0 ? ` (${kinds.join(', ')})` : ''}`,
          );
        else if (!doc)
          at(file, `${where}: ref "${e['ref']}": no ${ref.source} "${ref.name}" in ${dir}`);
        else if (!doc.anchors.has(ref.anchor))
          at(file, `${where}: ref "${e['ref']}": no heading #${ref.anchor} in ${doc.file}`);
      }
    });

    const has = (t: string) => events.some((e) => isObj(e) && e['type'] === t);
    const status = r['status'];
    if (r['repo'] === true) {
      // Amended 2026-11-27: a repo rule has no versions; its built event puts it in force.
      for (const k of ['since', 'target'])
        if (k in r) at(file, `${name}: a repo rule has no "${k}"`);
      if (has('shipped')) at(file, `${name}: a repo rule has no shipped event`);
      if (status === 'active' && !has('built'))
        at(file, `${name}: an active repo rule needs a built event`);
    } else {
      if (status === 'active') {
        if (!isStr(r['since'])) at(file, `${name}: an active rule needs "since"`);
        if (!has('shipped')) at(file, `${name}: an active rule needs a shipped event`);
      }
      // ADR 0003, amended 2026-11-29: a proposal may have no version yet.
      if (status === 'decided' && !isStr(r['target']))
        at(file, `${name}: a decided rule needs "target"`);
      if (status !== 'decided' && status !== 'proposed' && 'target' in r)
        at(file, `${name}: only a decided or proposed rule has "target"`);
    }
    // A rule withdrawn after it shipped closes on a removed event (amended 2026-12-07).
    if (status === 'withdrawn' && !has('withdrawn') && !has('removed'))
      at(file, `${name}: a withdrawn rule needs a withdrawn or removed event`);
    for (const s of ['rejected', 'superseded'] as const)
      if (status === s && !has(s)) at(file, `${name}: a ${s} rule needs a ${s} event`);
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
          file,
          `${name}: the ${label(e)} event closes a rule the ${label(prev)} event already closed: drop it, with a corrected event whose "corrects" is "${label(e)}" when it was already merged, or add a reopened event between them`,
        );
    });
    const last = setting.at(-1);
    if (last && isOneOf(CLOSES, last['type']) && !isOneOf(CLOSED_STATUSES, status)) {
      const want = STATUS_FOR[last['type']];
      at(
        file,
        `${name}: its last status-setting event, ${label(last)}, says the rule no longer holds, but its status is "${String(status)}": set "status" to "${want}"${want === 'superseded' ? ' with "supersededBy"' : ''}, or add a reopened event if it holds again`,
      );
    }
    if (status === 'superseded' && !isStr(r['supersededBy']))
      at(file, `${name}: a superseded rule needs "supersededBy"`);
    if (status !== 'superseded' && 'supersededBy' in r)
      at(file, `${name}: only a superseded rule has "supersededBy"`);
    // Decision 13: a version PR runs rules:ship, so no rule waits on a version already reached.
    if (
      (status === 'decided' || status === 'proposed') &&
      isStr(r['target']) &&
      input.version !== undefined &&
      isVersion(r['target']) &&
      compareVersions(input.version, r['target']) >= 0
    )
      at(
        file,
        `${name}: target ${r['target']} is reached (packages are at ${input.version}): run archeion ship ${r['target']}`,
      );
  }

  // ADRs from 0026 on: every decision and amendment has a `Rules:` line.
  for (const adr of adrs.values())
    if (fromRulesLines(adr.number, rulesLinesFrom()))
      for (const u of adr.unruled) at(`${adrDir()}/${adr.file}`, `${u} has no Rules: line`);

  // ADRs with `Rules:` lines.
  for (const adr of adrs.values())
    for (const id of adr.rulesIds)
      if (!known(id))
        at(`${adrDir()}/${adr.file}`, `Rules: line names "${id}", which isn't in ${rulesDir()}`);

  // ADR 0009 decision 4: for each heading unit of a counted ADR, the ids on its
  // `Rules:` line and the rules whose events cite its anchor are the same set.
  // A line marked `(bears on)` names a rule no event of which needs to cite it.
  const links = ruleLinks(rules.map(({ r }) => r));
  for (const adr of adrs.values()) {
    if (!fromRulesLines(adr.number, rulesLinesFrom()) && adr.rulesIds.length === 0) continue;
    const file = `${adrDir()}/${adr.file}`;
    for (const u of adr.units) for (const m of unitMismatches(links, adr, u)) at(file, m.message);
  }

  // The generated README, only once the registry itself is sound.
  if (problems.length === 0) {
    const want = renderReadme(reg, adrs, sources, history.gone);
    if (input.readme !== want) at(readmePath(), `out of date: run archeion build`);
  }
  return problems;
}

/** `archeion check`: the registry, its ADR refs and the README; returns the problems. */
export function runCheck(ws: Workspace): Problem[] {
  const root = ws.repoRoot;
  const readmeAbs = join(root, readmePath());
  const themeFile = relative(root, join(ws.home, THEME_FILE)).split('\\').join('/');
  const themeProblems = workspaceTheme(ws).problems.map((message) => ({
    file: themeFile,
    message,
  }));
  const reg = readRegistry(root);
  const adrs = readAdrs(root);
  return [
    ...themeProblems,
    ...checkRules({
      reg,
      adrs,
      history: readAdrHistory(gitIn(root), reg, adrs),
      sources: readSources(root),
      sourceProblems: sourceProblems(root),
      exists: (p) => existsSync(join(root, p)),
      readme: existsSync(readmeAbs) ? readText(readmeAbs) : undefined,
      version: packagesVersion(root),
    }),
  ];
}
