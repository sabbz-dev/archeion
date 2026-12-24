// The `archeion` command (ADR 0002): serve, build, check, triage, ship, migrate and skill. Every
// command rejects flags it doesn't know, so a typo never runs as something else.
import { parseArgs } from 'node:util';
import { runBuild, workspaceTheme } from './build.ts';
import { type CheckJson, runCheck } from './check.ts';
import { contrastWarnings } from './theme.ts';
import {
  CONFIG_FILE,
  ConfigError,
  formatNotes,
  openWorkspace,
  repoRootOf,
  type Workspace,
} from './config.ts';
import { type Git, gitIn } from './git.ts';
import { formatMigrate, MigrateRefused, migrateJson, runMigrate } from './migrate.ts';
import { recordState, runPairing } from './pairing.ts';
import { isVersion, type Problem } from './registry.ts';
import { serve } from './serve.ts';
import { runShip } from './ship.ts';
import {
  installSkill,
  isPrintName,
  packageInfo,
  PRINT_NAMES,
  printedSkill,
  skillNotes,
} from './skill.ts';
import {
  changedJson,
  formatTriage,
  formatTriageChanged,
  openingFacts,
  triage,
  triageChanged,
  triageInput,
} from './triage.ts';
import { printOneItemALine } from './work.ts';

const USAGE = `usage: archeion <command> [options]
       archeion --version

commands:
  serve                 the site on localhost (port 2724, or the next free one), rebuilt on change
  build                 the rules README and the site (web/ in the Archeion folder)
  check                 validates the registry, and pairs ADR changes with rule changes; for CI
  triage                what each ADR decides and what changed since the base, for the skill
  ship <version>        marks the rules planned for <version> as shipped
  migrate               moves the registry to this version's format; lists what's left to do
  skill                 installs the /archeion skill into the repo for coding agents

options:
  --root <dir>          the Archeion folder (found from archeion.json otherwise)
  serve:  --port <n>    the first port to try
  build:  --out <dir>   where the site goes   --base <path>  the path it's served under
          --specimen    also write the design system's specimen page
  check:  --base <rev>   pair, and read unchanged ADR refs, against the merge base of <rev>
                         and HEAD, not state.json's commit
          --no-rules     an ADR may change with no rules change (the edit changes no fact)
          --rules-moved  rule ids may disappear (rules moved to another registry)
          --record       after a pass, write HEAD to state.json
          --json         the problems and notices as JSON, with "version": 1
  triage: --base <rev>   read changes against the merge base of <rev> and HEAD
          --changed      only the ADRs changed since the base: their changed units,
                         their changes and their unparsed blocks
          --json         the skill's input, with "version": 3
  ship:   --date <YYYY-MM-DD>   --dry  list what would change, write nothing
  migrate: --dry-run     what it would change, written nowhere; works on a dirty tree
          --json         what it changed and the to-do, with "version": 1
  skill:  --dir <path>  the one skills folder to write, instead of .agents/skills
                        (and .claude/skills when the repo uses Claude Code)
          --force       replace a copy that was edited after it was installed
          --print init|migrate  print that part of the skill, and install nothing
`;

type Spec = Record<string, { type: 'string' | 'boolean' }>;
const COMMON: Spec = { root: { type: 'string' }, help: { type: 'boolean' } };
const COMMANDS: Record<string, Spec> = {
  serve: { port: { type: 'string' } },
  build: { out: { type: 'string' }, base: { type: 'string' }, specimen: { type: 'boolean' } },
  check: {
    base: { type: 'string' },
    'no-rules': { type: 'boolean' },
    'rules-moved': { type: 'boolean' },
    record: { type: 'boolean' },
    json: { type: 'boolean' },
  },
  triage: { base: { type: 'string' }, changed: { type: 'boolean' }, json: { type: 'boolean' } },
  ship: { date: { type: 'string' }, dry: { type: 'boolean' } },
  migrate: { 'dry-run': { type: 'boolean' }, json: { type: 'boolean' } },
  skill: { dir: { type: 'string' }, force: { type: 'boolean' }, print: { type: 'string' } },
};
/** `skill` runs before there's an Archeion folder, so it takes no `--root`. */
const NO_ROOT = new Set(['skill']);

class UsageError extends Error {}

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    process.stdout.write(USAGE);
    return command ? 0 : 1;
  }
  if (command === '--version' || command === '-v') {
    process.stdout.write(`${packageInfo().version}\n`);
    return 0;
  }
  const spec = COMMANDS[command];
  if (!spec) throw new UsageError(`unknown command "${command}"`);
  const options: Spec = NO_ROOT.has(command)
    ? { help: { type: 'boolean' }, ...spec }
    : { ...COMMON, ...spec };
  let parsed;
  try {
    parsed = parseArgs({
      args: rest,
      options,
      strict: true,
      allowPositionals: command === 'ship',
    });
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
  const v = parsed.values as Record<string, string | boolean | undefined>;
  if (v['help']) {
    process.stdout.write(USAGE);
    return 0;
  }

  if (command === 'skill') {
    const name = v['print'];
    if (typeof name === 'string') {
      if (!isPrintName(name))
        throw new UsageError(`--print takes ${PRINT_NAMES.join(' or ')}, not "${name}"`);
      if (v['dir'] !== undefined || v['force'] !== undefined)
        throw new UsageError('--print installs nothing, so it takes no --dir or --force');
      process.stdout.write(printedSkill(name));
      return 0;
    }
    const repoRoot = repoRootOf(process.cwd());
    const outcomes = installSkill(repoRoot, {
      ...(typeof v['dir'] === 'string' ? { dir: v['dir'] } : {}),
      force: v['force'] === true,
    });
    const refused = outcomes.filter((o) => o.kind === 'refused');
    for (const o of outcomes) {
      if (o.kind === 'refused') console.error(`refused ${o.file}: ${o.reason}`);
      else if (refused.length === 0) {
        const what =
          o.kind === 'updated' ? `updated from ${o.from ?? 'an unknown version'}` : o.kind;
        console.log(`archeion skill ${what} ${o.file} (${o.why})`);
      }
    }
    if (refused.length > 0) {
      console.error(
        'archeion skill wrote nothing. Keep your edits, or run it again with --force to replace them.',
      );
      return 1;
    }
    return 0;
  }

  const root = typeof v['root'] === 'string' ? v['root'] : undefined;
  if (command === 'check') return runCheckCommand(root, v);
  if (command === 'migrate') return runMigrateCommand(root, v);

  const ws = openWorkspace(process.cwd(), root);
  // A registry in the previous format is read with a notice (ADR 0011, amended: Q132).
  // triage carries it in its notes, so its JSON stays the only thing on stdout.
  const formatNotices = formatNotes(ws.config);
  if (command !== 'triage') for (const n of formatNotices) console.warn(`note: ${n}`);

  if (command === 'triage') {
    const git = gitIn(ws.repoRoot);
    const base = typeof v['base'] === 'string' ? { base: v['base'] } : {};
    const input = triageInput(ws, git, base);
    input.notes.unshift(...formatNotices);
    const t = v['changed'] === true ? triageChanged(input) : triage(input);
    if (v['json'] === true) {
      // `--changed` one item a line (question 230); the full output `init` reads, two-space.
      process.stdout.write(
        'work' in t
          ? printOneItemALine(changedJson(t, openingFacts(ws, packageInfo().version)))
          : `${JSON.stringify(t, null, 2)}\n`,
      );
      return 0;
    }
    // The text says when there is nothing for an agent to do: the early-stop test
    // holds and `check` passes (ADR 0012, decision 6).
    const opts = { nothingToDo: t.earlyStop && checkPasses(ws, git, base) };
    process.stdout.write(
      'withoutUnits' in t ? formatTriage(t, opts) : formatTriageChanged(t, opts),
    );
    return 0;
  }

  if (command === 'build') {
    const opts: { out?: string; base?: string; specimen?: boolean } = {};
    if (typeof v['out'] === 'string') opts.out = v['out'];
    if (typeof v['base'] === 'string') opts.base = v['base'];
    if (v['specimen'] === true) opts.specimen = true;
    for (const f of runBuild(ws, opts)) console.log(`archeion build wrote ${f}`);
    const look = workspaceTheme(ws);
    for (const w of [...look.notes, ...contrastWarnings(look.theme)]) console.warn(`warning: ${w}`);
    return 0;
  }

  if (command === 'ship') {
    if (parsed.positionals.length !== 1) throw new UsageError('ship takes one version');
    const version = parsed.positionals[0]!;
    if (!isVersion(version)) throw new UsageError(`"${version}" isn't a version`);
    const date = v['date'];
    if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(date)))
      throw new UsageError('--date takes YYYY-MM-DD');
    const res = runShip(ws, {
      version,
      ...(typeof date === 'string' ? { date } : {}),
      dry: v['dry'] === true,
    });
    if (res.dateFrom === 'today')
      console.warn(
        `warning: there's no ${res.tag} tag and no --date, so the shipped events are dated today (${res.date}). Tag the release first, or pass --date.`,
      );
    const n = [...res.shipped.values()].reduce((a, ids) => a + ids.length, 0);
    const verb = v['dry'] === true ? 'would make' : 'made';
    console.log(
      `archeion ship ${version}: ${verb} ${n} rule(s) active, dated ${res.date}, citing ${res.tag}`,
    );
    for (const [file, ids] of res.shipped) console.log(`  ${file}: ${ids.join(', ')}`);
    return 0;
  }

  // serve
  const portArg = v['port'];
  let port: number | undefined;
  if (portArg !== undefined) {
    port = Number(portArg);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new UsageError('--port takes a port number');
  }
  const served = await serve(ws, port === undefined ? {} : { port });
  console.log(`archeion serve: ${served.url} (Ctrl+C to stop)`);
  await new Promise<void>((resolve) => process.once('SIGINT', () => resolve()));
  await served.close();
  return 0;
}

/** Whether `archeion check`, with the same base, would pass: no problems, notices aside. */
function checkPasses(ws: Workspace, git: Git, opts: { base?: string }): boolean {
  return (
    runCheck(ws, opts).problems.length === 0 && runPairing(ws, git, opts).problems.length === 0
  );
}

/** One problem as a line: GitHub's annotation in Actions, plain text otherwise. */
const problemLine = (p: Problem, ci: boolean): string =>
  ci
    ? `::error file=${p.file}::${p.message} [${p.id}]`
    : `error   ${p.file}: ${p.message} [${p.id}]`;

/**
 * `archeion check`. A workspace that can't be opened (no archeion.json, a bad field, a
 * format this version doesn't read) is one problem with its id (ADR 0011, amended: Q140).
 * With `--json`, one JSON object on stdout and nothing else (Q142).
 */
function runCheckCommand(
  root: string | undefined,
  v: Record<string, string | boolean | undefined>,
): number {
  const t0 = performance.now();
  const json = v['json'] === true;
  const ci = !json && process.env['GITHUB_ACTIONS'] === 'true';
  const report = (problems: Problem[], notes: string[], recorded?: string): void => {
    if (json) {
      const out: CheckJson = {
        version: 1,
        problems: problems.map((p) => ({
          id: p.id,
          file: p.file,
          message: p.message,
          ...(p.rule === undefined ? {} : { rule: p.rule }),
        })),
        notices: notes.map((message) => ({ message })),
        ...(recorded === undefined ? {} : { recorded }),
      };
      process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
      return;
    }
    for (const n of notes) console.log(ci ? `::notice::${n}` : `note    ${n}`);
    for (const p of problems) console.log(problemLine(p, ci));
    const ms = Math.round(performance.now() - t0);
    console.log(
      problems.length === 0
        ? `archeion check passed in ${ms} ms`
        : `archeion check: ${problems.length} problem(s), in ${ms} ms`,
    );
    if (recorded !== undefined)
      console.log(`archeion check recorded ${recorded.slice(0, 7)} in state.json`);
  };

  let ws;
  try {
    ws = openWorkspace(process.cwd(), root);
  } catch (e) {
    const id = e instanceof ConfigError ? e.id : 'config.invalid';
    report([{ id, file: CONFIG_FILE, message: e instanceof Error ? e.message : String(e) }], []);
    return 1;
  }
  const git = gitIn(ws.repoRoot);
  const pairing = runPairing(ws, git, {
    ...(typeof v['base'] === 'string' ? { base: v['base'] } : {}),
    noRules: v['no-rules'] === true,
    rulesMoved: v['rules-moved'] === true,
  });
  const checked = runCheck(ws, typeof v['base'] === 'string' ? { base: v['base'] } : {});
  const problems = [...checked.problems, ...pairing.problems];
  const look = workspaceTheme(ws);
  const notes = [
    ...formatNotes(ws.config),
    ...checked.notices,
    ...pairing.notes,
    ...skillNotes(ws.repoRoot),
    ...look.notes,
    ...contrastWarnings(look.theme),
  ];
  if (problems.length > 0 || v['record'] !== true) {
    report(problems, notes);
    return problems.length > 0 ? 1 : 0;
  }
  const head = recordState(ws, git);
  if (!head) {
    report(problems, notes);
    console.error('archeion check --record: no commit to record');
    return 1;
  }
  report(problems, notes, head);
  return 0;
}

/**
 * `archeion migrate` (ADR 0011, amended: Q146). It opens any older format without the
 * format notice, and refuses a newer one through openWorkspace. It exits 0 with a to-do
 * pending, since `check` carries those failures; 1 when it refuses or a file can't be read.
 */
function runMigrateCommand(
  root: string | undefined,
  v: Record<string, string | boolean | undefined>,
): number {
  const ws = openWorkspace(process.cwd(), root, { readOlder: true });
  const dry = v['dry-run'] === true;
  let res;
  try {
    res = runMigrate(ws, { dry });
  } catch (e) {
    if (!(e instanceof MigrateRefused)) throw e;
    console.error(e.message);
    return 1;
  }
  process.stdout.write(
    v['json'] === true ? `${JSON.stringify(migrateJson(res), null, 2)}\n` : formatMigrate(res, dry),
  );
  return 0;
}

/** Runs the command line and returns the exit code: 0 ok, 1 failed, 2 bad usage. */
export async function run(argv: string[]): Promise<number> {
  try {
    return await main(argv);
  } catch (e) {
    const usage = e instanceof UsageError;
    console.error(`archeion: ${e instanceof Error ? e.message : String(e)}`);
    if (usage) process.stderr.write(`\n${USAGE}`);
    return usage ? 2 : 1;
  }
}

if (import.meta.main) process.exitCode = await run(process.argv.slice(2));
