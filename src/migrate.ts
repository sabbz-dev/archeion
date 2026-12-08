// `archeion migrate [--dry-run] [--json]` (ADR 0011, decision 3, amended: Q134, Q143,
// Q146): moves a registry to the format this version writes, one format at a time.
// The parts that need no judgement are done here; what's left is a to-do of `check`
// problems, finished by the skill's `/archeion update`.
//
// It writes only the files it changes, as 2-space JSON with the keys in their order.
// It never touches state.json, web/, .gitignore, rules/schema.json or an ADR, and it
// never removes, retypes or redates a past event: it may repoint an event's ref, since
// pairing keys past events on their type and date (ADR 0007, amended 2026-12-06).
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { adrsNamed, adrStem } from './adr.ts';
import { renderReadme, workspaceTheme } from './build.ts';
import {
  checkRegistry,
  CLOSED_STATUSES,
  CLOSES,
  type CheckJson,
  OPENS,
  STATUS_FOR,
} from './check.ts';
import { CONFIG_FILE, FORMAT_VERSION, readText, type Workspace } from './config.ts';
import { type Git, gitIn } from './git.ts';
import { readAdrHistory } from './history.ts';
import { CHECK_IDS } from './ids.ts';
import { runPairing } from './pairing.ts';
import {
  type Adr,
  type AdrHistory,
  keywordsFile,
  packagesVersion,
  parseRef,
  type Problem,
  readAdrs,
  readmePath,
  readRegistry,
  readSources,
  type Registry,
  rulesDir,
  sourceProblems,
} from './registry.ts';
import { THEME_FILE, themeProblemId } from './theme.ts';

/** One change `migrate` made, or would make on a dry run. */
export interface Applied {
  step: string;
  file: string;
  message: string;
  rule?: string;
}

/** `archeion migrate --json` (ADR 0011, amended: Q134). */
export interface MigrateJson {
  version: 1;
  from: number;
  to: number;
  applied: Applied[];
  /** The format problems `check` still finds, for `/archeion update` to finish. */
  todo: CheckJson['problems'];
  /** How many other problems `check` finds: pairing, or the repo around the registry. */
  otherProblems: number;
  notices: { message: string }[];
}

export interface MigrateResult extends MigrateJson {
  /** The files written; none on a dry run. */
  written: string[];
}

/** What the steps work on: the config as parsed JSON, and the registry, in memory. */
interface Draft {
  config: Record<string, unknown>;
  /** archeion.json's repo-relative path, for messages. */
  configFile: string;
  reg: Registry;
  adrs: Map<string, Adr>;
  history: AdrHistory;
  applied: Applied[];
  /** Registry files a step changed. */
  touched: Set<string>;
}

/** One format's move to the next. Add the next one here when the format changes again. */
interface Migration {
  from: number;
  to: number;
  steps: ((d: Draft) => void)[];
}

const MIGRATIONS: readonly Migration[] = [
  {
    from: 0,
    to: 1,
    steps: [writeFormatVersion(1), closeRules, repointSharedNumbers, repointRenamed],
  },
];

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  list.some((x) => x === v);

/** Every rule object in the registry, with its file. */
function* rulesIn(reg: Registry): Generator<{ file: string; r: Record<string, unknown> }> {
  for (const f of reg.files)
    if (Array.isArray(f.data)) for (const r of f.data) if (isObj(r)) yield { file: f.path, r };
}

/** Every event object of a rule. */
const eventsOf = (r: Record<string, unknown>): Record<string, unknown>[] =>
  Array.isArray(r['events']) ? r['events'].filter(isObj) : [];

const nameOf = (r: Record<string, unknown>): string | undefined =>
  typeof r['id'] === 'string' ? r['id'] : undefined;

/** `"formatVersion": n` in archeion.json, after `$schema`, or first. */
function writeFormatVersion(n: number): (d: Draft) => void {
  return (d) => {
    const entries = Object.entries(d.config).filter(([k]) => k !== 'formatVersion');
    const at = entries.findIndex(([k]) => k === '$schema') + 1;
    entries.splice(at, 0, ['formatVersion', n]);
    d.config = Object.fromEntries(entries);
    d.applied.push({
      step: 'format-version',
      file: d.configFile,
      message: `"formatVersion": ${n}`,
    });
  };
}

/**
 * A rule whose last status-setting event closes it gets the status that event asks for,
 * set in place, and loses its `target`, or `ship` would make it active again. A rule
 * superseded with no `supersededBy` is left for the to-do: which rule replaced it is a
 * judgement.
 */
function closeRules(d: Draft): void {
  for (const { file, r } of rulesIn(d.reg)) {
    const setting = eventsOf(r).filter(
      (e) => isOneOf(CLOSES, e['type']) || isOneOf(OPENS, e['type']),
    );
    const last = setting.at(-1);
    if (!last || !isOneOf(CLOSES, last['type']) || isOneOf(CLOSED_STATUSES, r['status'])) continue;
    const want = STATUS_FOR[last['type']];
    if (want === 'superseded' && typeof r['supersededBy'] !== 'string') continue;
    const was = String(r['status']);
    r['status'] = want;
    const dropped = 'target' in r;
    delete r['target'];
    d.touched.add(file);
    const rule = nameOf(r);
    d.applied.push({
      step: 'close-rule',
      file,
      message: `${rule ?? 'a rule'}: status "${was}" to "${want}", as its last event, ${last['type']} ${String(last['date'])}, says${dropped ? '; "target" dropped' : ''}`,
      ...(rule === undefined ? {} : { rule }),
    });
  }
}

/** An event's ref changed to `to`, with its applied entry. */
function repoint(
  d: Draft,
  file: string,
  r: Record<string, unknown>,
  e: Record<string, unknown>,
  step: string,
  to: string,
  why: string,
): void {
  const from = String(e['ref']);
  e['ref'] = to;
  d.touched.add(file);
  const rule = nameOf(r);
  d.applied.push({
    step,
    file,
    message: `${rule ?? 'a rule'}: ref "${from}" to "${to}" (${why})`,
    ...(rule === undefined ? {} : { rule }),
  });
}

/** A bare number several ADR files share, repointed when exactly one of them has the heading. */
function repointSharedNumbers(d: Draft): void {
  for (const { file, r } of rulesIn(d.reg))
    for (const e of eventsOf(r)) {
      const ref = typeof e['ref'] === 'string' ? parseRef(e['ref']) : undefined;
      if (ref?.kind !== 'adr' || ref.file !== undefined) continue;
      const named = adrsNamed(d.adrs, ref);
      if (named.length < 2) continue;
      const fit = named.filter((a) => a.anchors.has(ref.anchor));
      if (fit.length !== 1) continue;
      const to = `adr/${adrStem(fit[0]!.file)}#${ref.anchor}`;
      repoint(d, file, r, e, 'repoint-shared', to, `only ${fit[0]!.file} has the heading`);
    }
}

/** A ref to an ADR git saw renamed, repointed when the new file has the heading. */
function repointRenamed(d: Draft): void {
  for (const { file, r } of rulesIn(d.reg))
    for (const e of eventsOf(r)) {
      const ref = typeof e['ref'] === 'string' ? parseRef(e['ref']) : undefined;
      if (ref?.kind !== 'adr' || adrsNamed(d.adrs, ref).length > 0) continue;
      const [gone, ...more] = adrsNamed(d.history.gone, ref);
      if (!gone || more.length > 0 || gone.movedTo === undefined) continue;
      const to = d.adrs.get(gone.movedTo);
      if (!to?.anchors.has(ref.anchor)) continue;
      repoint(
        d,
        file,
        r,
        e,
        'repoint-renamed',
        `adr/${adrStem(to.file)}#${ref.anchor}`,
        `${gone.file} was renamed to ${to.file}`,
      );
    }
}

/** The tracked files with changes, from `git status`; `undefined` outside a git repo. */
function dirtyFiles(git: Git): string[] | undefined {
  if (git.run(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true') return undefined;
  const out = git.run(['status', '--porcelain', '--untracked-files=no']);
  if (out === undefined) return undefined;
  return out
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => l.slice(3));
}

/** An error `migrate` stops on before it writes anything. */
export class MigrateRefused extends Error {}

const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;

/**
 * `archeion migrate`: moves the registry in `ws` to this version's format. `ws` is
 * opened with `readOlder`, so any older format reads. Throws `MigrateRefused` when
 * a real run meets a dirty tree, or a file it would rewrite isn't valid JSON.
 */
export function runMigrate(ws: Workspace, opts: { dry?: boolean } = {}): MigrateResult {
  const root = ws.repoRoot;
  const git = gitIn(root);
  const from = ws.config.formatVersion;
  if (!opts.dry) {
    const dirty = dirtyFiles(git);
    if (dirty === undefined)
      throw new MigrateRefused(
        'archeion migrate rewrites files, so it runs in a git repo; run it with --dry-run to see what it would change',
      );
    if (dirty.length > 0)
      throw new MigrateRefused(
        `archeion migrate needs a clean tree, so its changes can be reviewed on their own: commit or stash ${dirty.slice(0, 3).join(', ')}${dirty.length > 3 ? ` and ${dirty.length - 3} more` : ''} first, or run it with --dry-run`,
      );
  }

  const configPath = join(ws.home, CONFIG_FILE);
  const rawConfig: unknown = existsSync(configPath) ? JSON.parse(readText(configPath)) : {};
  const reg = readRegistry(root);
  const unreadable = [
    ...reg.files.filter((f) => isObj(f.data) && 'parseError' in f.data).map((f) => f.path),
    ...(isObj(reg.keywords) && 'parseError' in reg.keywords ? [keywordsFile()] : []),
  ];
  if (unreadable.length > 0)
    throw new MigrateRefused(
      `archeion migrate can't rewrite what it can't read: ${unreadable.join(', ')} ${unreadable.length === 1 ? "isn't" : "aren't"} valid JSON; fix ${unreadable.length === 1 ? 'it' : 'them'} first`,
    );
  const adrs = readAdrs(root);
  const draft: Draft = {
    config: isObj(rawConfig) ? rawConfig : {},
    configFile: `${relativeHome(ws)}${CONFIG_FILE}`,
    reg,
    adrs,
    history: readAdrHistory(git, reg, adrs),
    applied: [],
    touched: new Set(),
  };
  let at = from;
  for (const m of MIGRATIONS) {
    if (m.from !== at) continue;
    for (const step of m.steps) step(draft);
    at = m.to;
  }
  // A step may have repointed the refs that needed git history; read it again.
  if (draft.touched.size > 0) draft.history = readAdrHistory(git, reg, adrs);

  // The README, as build writes it, once the registry has moved.
  const sources = readSources(root);
  const readmeAbs = join(root, readmePath());
  const onDisk = existsSync(readmeAbs) ? readText(readmeAbs) : undefined;
  let readme = onDisk;
  if (at !== from) {
    try {
      readme = renderReadme(reg, adrs, sources, draft.history.gone);
    } catch {
      // A registry too broken to render keeps its README; check names what's wrong.
    }
    if (readme !== onDisk)
      draft.applied.push({
        step: 'readme',
        file: readmePath(),
        message: 'rebuilt, as archeion build writes it',
      });
  }

  const written: string[] = [];
  if (!opts.dry && at !== from) {
    writeFileSync(configPath, json(draft.config));
    written.push(draft.configFile);
    for (const f of reg.files)
      if (draft.touched.has(f.path)) {
        writeFileSync(join(root, f.path), json(f.data));
        written.push(f.path);
      }
    if (readme !== undefined && readme !== onDisk) {
      writeFileSync(readmeAbs, readme);
      written.push(readmePath());
    }
  }

  // What check still finds, on the registry as migrated.
  const themeFile = `${relativeHome(ws)}${THEME_FILE}`;
  const checked = checkRegistry({
    reg,
    adrs,
    history: draft.history,
    sources,
    sourceProblems: sourceProblems(root),
    exists: (p) => existsSync(join(root, p)),
    readme,
    version: packagesVersion(root),
    formatVersion: at,
  });
  const look = workspaceTheme(ws);
  const problems: Problem[] = [
    ...look.problems.map((message) => ({ id: themeProblemId(message), file: themeFile, message })),
    ...checked.problems,
    ...runPairing(ws, git).problems,
  ];
  // A Problem is already the shape check --json gives.
  const todo = problems.filter((p) => CHECK_IDS[p.id].class === 'format');

  const notices: string[] = [...checked.notices];
  if (existsSync(join(root, rulesDir(), 'schema.json')))
    notices.push(
      `${rulesDir()}/schema.json is left as it is: @sabbz/archeion ships the format's schemas in schema/v${FORMAT_VERSION}/ now, and the README's "Schemas for your editor" shows the .vscode/settings.json mapping. Delete the old file once your editor uses them`,
    );
  if (at !== from)
    notices.push(
      `commit this with @sabbz/archeion bumped in package.json and in the CI workflow's npx pin, in the same commit, then run archeion skill: a CI on an older Archeion stops on format ${at}`,
    );

  return {
    version: 1,
    from,
    to: at,
    applied: draft.applied,
    todo,
    otherProblems: problems.length - todo.length,
    notices: notices.map((message) => ({ message })),
    written,
  };
}

/** The Archeion folder relative to the repo root, with a trailing slash; empty at the root. */
function relativeHome(ws: Workspace): string {
  const rel = ws.home
    .slice(ws.repoRoot.length)
    .replace(/^[\\/]+/, '')
    .split('\\')
    .join('/');
  return rel === '' ? '' : `${rel}/`;
}

/** The result as text: what moved, then the to-do grouped by id. */
export function formatMigrate(res: MigrateResult, dry: boolean): string {
  const lines: string[] = [];
  if (res.from === res.to) lines.push(`archeion migrate: format ${res.to}, nothing to migrate`);
  else
    lines.push(
      `archeion migrate: format ${res.from} to ${res.to}${dry ? ' (dry run: nothing written)' : ''}`,
    );
  for (const a of res.applied) lines.push(`  ${a.step.padEnd(16)}${a.file}: ${a.message}`);
  for (const f of res.written) lines.push(`archeion migrate wrote ${f}`);
  if (res.todo.length > 0) {
    lines.push('', `to do: ${res.todo.length} problem(s), for /archeion update to finish`);
    const byId = new Map<string, typeof res.todo>();
    for (const p of res.todo) byId.set(p.id, [...(byId.get(p.id) ?? []), p]);
    for (const [id, list] of byId) {
      lines.push(`  ${id} (${list.length})`);
      for (const p of list) lines.push(`    ${p.file}: ${p.message}`);
    }
  }
  if (res.otherProblems > 0)
    lines.push(
      '',
      `check also fails on ${res.otherProblems} problem(s) that aren't part of migrating (pairing, or the repo around the registry): run archeion check`,
    );
  for (const n of res.notices) lines.push(`note    ${n.message}`);
  return `${lines.join('\n')}\n`;
}

/** The JSON form, without the files written. */
export function migrateJson(res: MigrateResult): MigrateJson {
  const { written: _written, ...out } = res;
  return out;
}
