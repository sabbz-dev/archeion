// Pairing ADR changes with registry changes (ADR 0007): since a base commit,
// a counted ADR that changed needs a change under rules/, and no rule id or
// alias disappears. The base is `state.commit` in state.json (or its date when
// a squash or rebase removed it), or the merge base of `--base <rev>` and HEAD.
// `--record` moves `state.commit` to HEAD once every check passes.
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homeRel, readText, type Workspace } from './config.ts';
import { changedBetween, commitOf, filesAt, type Git, showAt } from './git.ts';
import { adrFileNumber, readRulesLines } from './adr.ts';
import { adrDir, NOT_RULE_FILES, type Problem, rulesDir } from './registry.ts';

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
  /** `adr.files` from archeion.json. */
  adrFiles: readonly string[];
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
  const { read } = input;
  const problems: Problem[] = [];
  const prefix = `${input.adrDir}/`;

  // Decision 3: which ADR changes count.
  const counted = input.changed.filter((p) => {
    if (!p.startsWith(prefix)) return false;
    const n = adrFileNumber(p.slice(prefix.length), input.adrFiles);
    if (n === undefined) return false;
    if (Number(n) >= Number(input.rulesLinesFrom)) return true;
    const { base, head } = read(p);
    return readRulesLines(base ?? '').length > 0 || readRulesLines(head ?? '').length > 0;
  });
  const touchesRules = input.changed.some((p) => p.startsWith(`${input.rulesDir}/`));
  if (counted.length > 0 && !touchesRules && !input.noRules)
    for (const p of counted)
      problems.push({
        file: p,
        message: `changed since ${input.baseName}, but ${input.rulesDir}/ didn't: update the rules it adds or changes, or pass --no-rules if the edit changes no fact`,
      });

  // Decision 4: no id or alias disappears.
  const before = new Set(input.baseRuleFiles.flatMap((p) => idsIn(read(p).base)));
  const after = new Set(input.headRuleFiles.flatMap((p) => idsIn(read(p).head)));
  const gone = [...before].filter((id) => !after.has(id));
  gone.sort();
  if (gone.length > 0 && !input.rulesMoved)
    problems.push({
      file: input.rulesDir,
      message: `rule ids removed since ${input.baseName}: ${gone.join(', ')}. A rule that stops holding changes status, and a renamed one keeps its old id in "aliases"; pass --rules-moved only when rules moved to another registry`,
    });
  return problems;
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

/** state.json in the Archeion folder; empty when it's missing. */
export function readState(home: string): State {
  const path = join(home, STATE_FILE);
  if (!existsSync(path)) return {};
  const raw: unknown = JSON.parse(readText(path));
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

/** The pairing for the workspace's repo (ADR 0007). */
export function runPairing(ws: Workspace, git: Git, opts: PairOptions = {}): PairResult {
  const stateFile = homeRel() === '.' ? STATE_FILE : `${homeRel()}/${STATE_FILE}`;
  if (git.run(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true')
    return { problems: [], notes: ['pairing skipped: not in a git repo'] };
  const head = commitOf(git, 'HEAD');
  if (!head) return { problems: [], notes: ['pairing skipped: no commit yet'] };
  const base = findBase(git, readState(ws.home), stateFile, opts.base);
  if (base.kind === 'skip') return { problems: [], notes: [base.note] };
  if (base.kind === 'problem') return { problems: [base.problem], notes: [] };
  const changed = changedBetween(git, base.commit, head) ?? [];
  const dir = rulesDir();
  const ruleFiles = (rev: string) => filesAt(git, rev, dir).filter((p) => isRuleFile(p, dir));
  const problems = pairProblems({
    changed,
    adrDir: adrDir(),
    adrFiles: ws.config.adr.files,
    rulesDir: dir,
    rulesLinesFrom: ws.config.rulesLinesFrom,
    baseRuleFiles: ruleFiles(base.commit),
    headRuleFiles: ruleFiles(head),
    read: (p) => ({ base: showAt(git, base.commit, p), head: showAt(git, head, p) }),
    noRules: opts.noRules === true,
    rulesMoved: opts.rulesMoved === true,
    baseName: base.name,
  });
  return { problems, notes: base.note ? [base.note] : [] };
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
