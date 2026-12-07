// The `archeion` command (ADR 0002): serve, build, check, triage, ship and skill. Every
// command rejects flags it doesn't know, so a typo never runs as something else.
import { parseArgs } from 'node:util';
import { runBuild, workspaceTheme } from './build.ts';
import { runCheck } from './check.ts';
import { contrastWarnings } from './theme.ts';
import { openWorkspace, repoRootOf } from './config.ts';
import { gitIn } from './git.ts';
import { recordState, runPairing } from './pairing.ts';
import { isVersion } from './registry.ts';
import { serve } from './serve.ts';
import { runShip } from './ship.ts';
import { installSkill, packageInfo, skillNotes } from './skill.ts';
import { formatTriage, runTriage } from './triage.ts';

const USAGE = `usage: archeion <command> [options]
       archeion --version

commands:
  serve                 the site on localhost (port 2724, or the next free one), rebuilt on change
  build                 the rules README and the site (web/ in the Archeion folder)
  check                 validates the registry, and pairs ADR changes with rule changes; for CI
  triage                what each ADR decides and what changed since the base, for the skill
  ship <version>        marks the rules planned for <version> as shipped
  skill                 installs the /archeion skill into the repo for coding agents

options:
  --root <dir>          the Archeion folder (found from archeion.json otherwise)
  serve:  --port <n>    the first port to try
  build:  --out <dir>   where the site goes   --base <path>  the path it's served under
          --specimen    also write the design system's specimen page
  check:  --base <rev>   pair against the merge base of <rev> and HEAD, not state.json's commit
          --no-rules     an ADR may change with no rules change (the edit changes no fact)
          --rules-moved  rule ids may disappear (rules moved to another registry)
          --record       after a pass, write HEAD to state.json
  triage: --base <rev>   read changes against the merge base of <rev> and HEAD
          --json         the skill's input, with "version": 1
  ship:   --date <YYYY-MM-DD>   --dry  list what would change, write nothing
  skill:  --dir <path>  the one skills folder to write, instead of .agents/skills
                        (and .claude/skills when the repo uses Claude Code)
          --force       replace a copy that was edited after it was installed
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
  },
  triage: { base: { type: 'string' }, json: { type: 'boolean' } },
  ship: { date: { type: 'string' }, dry: { type: 'boolean' } },
  skill: { dir: { type: 'string' }, force: { type: 'boolean' } },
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

  const ws = openWorkspace(process.cwd(), typeof v['root'] === 'string' ? v['root'] : undefined);

  if (command === 'check') {
    const t0 = performance.now();
    const git = gitIn(ws.repoRoot);
    const pairing = runPairing(ws, git, {
      ...(typeof v['base'] === 'string' ? { base: v['base'] } : {}),
      noRules: v['no-rules'] === true,
      rulesMoved: v['rules-moved'] === true,
    });
    const problems = [...runCheck(ws), ...pairing.problems];
    const ci = process.env['GITHUB_ACTIONS'] === 'true';
    const look = workspaceTheme(ws);
    const themeNotes = [...look.notes, ...contrastWarnings(look.theme)];
    for (const n of [...pairing.notes, ...skillNotes(ws.repoRoot), ...themeNotes])
      console.log(ci ? `::notice::${n}` : `note    ${n}`);
    for (const p of problems)
      console.log(ci ? `::error file=${p.file}::${p.message}` : `error   ${p.file}: ${p.message}`);
    const ms = Math.round(performance.now() - t0);
    console.log(
      problems.length === 0
        ? `archeion check passed in ${ms} ms`
        : `archeion check: ${problems.length} problem(s), in ${ms} ms`,
    );
    if (problems.length > 0) return 1;
    if (v['record'] === true) {
      const head = recordState(ws, git);
      if (!head) {
        console.error('archeion check --record: no commit to record');
        return 1;
      }
      console.log(`archeion check recorded ${head.slice(0, 7)} in state.json`);
    }
    return 0;
  }

  if (command === 'triage') {
    const t = runTriage(
      ws,
      gitIn(ws.repoRoot),
      typeof v['base'] === 'string' ? { base: v['base'] } : {},
    );
    process.stdout.write(v['json'] === true ? `${JSON.stringify(t, null, 2)}\n` : formatTriage(t));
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
