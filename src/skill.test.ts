import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { readText } from './config.ts';
import {
  installSkill,
  isUnedited,
  packageInfo,
  ON_REQUEST_SOURCE,
  PACKAGE_ROOT,
  PRINT_NAMES,
  printedSkill,
  RELATIVE_LINK,
  SKILL_SOURCE,
  skillFor,
  skillLinkProblems,
  skillNotes,
  versionOf,
} from './skill.ts';
import { NO_NAMES } from './adr.ts';
import { changedJson, triageChanged } from './triage.ts';
import { NO_FACTS } from './work.ts';
import { EVENT_TYPES } from './registry.ts';

const REPO = 'https://github.com/sabbz-dev/archeion';
const at = (version: string) => ({ version, repoUrl: REPO });
const SOURCE = readText(SKILL_SOURCE);

const repo = (): string => mkdtempSync(join(tmpdir(), 'archeion-skill-'));
const read = (root: string, rel: string) => readFileSync(join(root, rel), 'utf8');
const SHARED = '.agents/skills/archeion/SKILL.md';
const CLAUDE = '.claude/skills/archeion/SKILL.md';

describe('the installed skill', () => {
  const text = skillFor(SOURCE, at('1.2.3'));

  it('names its version only in its metadata, where the skill reads it', () => {
    expect(versionOf(text)).toBe('1.2.3');
    expect(text.match(/1\.2\.3/g)).toHaveLength(1);
    expect(text).not.toMatch(/@sabbz\/archeion@\d/);
    expect(text).toContain('npx @sabbz/archeion@<version> <command>');
  });

  it("doesn't point at Archeion's own ADRs, which the repo doesn't have", () => {
    expect(text).not.toContain('docs/adr/');
  });

  it('would link a relative link to the ADRs at its version tag', () => {
    const linked = skillFor(
      `${SOURCE}\n[format](../docs/adr/0003-the-registry-format.md)\n`,
      at('1.2.3'),
    );
    expect(linked).toContain(`](${REPO}/blob/v1.2.3/docs/adr/0003-the-registry-format.md)`);
    expect(linked).not.toMatch(/\]\(\.\.\//);
  });

  it('keeps its frontmatter and adds the metadata to it', () => {
    expect(text).toMatch(
      /^---\nname: archeion\ndescription: .+\nmetadata:\n {2}archeion-version: "1\.2\.3"\n {2}archeion-fingerprint: "sha256-[0-9a-f]{64}"\n---\n/,
    );
  });

  it('matches its own fingerprint until someone edits it', () => {
    expect(isUnedited(text)).toBe(true);
    expect(isUnedited(text.replace('# Archeion', '# Archeion, our way'))).toBe(false);
    expect(isUnedited(SOURCE)).toBe(false);
  });

  it('reads the version and repo from package.json', () => {
    const info = packageInfo(PACKAGE_ROOT);
    expect(info.repoUrl).toBe(REPO);
    expect(info.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe('checking the source before packaging', () => {
  it('passes on the skill as shipped', () => {
    expect(skillLinkProblems(SOURCE, PACKAGE_ROOT, at('1.2.3'))).toEqual([]);
  });

  it('names a link that opens no file, and a source with no frontmatter', () => {
    const broken = `${SOURCE}\n[gone](../docs/adr/9999-gone.md)\n`;
    expect(skillLinkProblems(broken, PACKAGE_ROOT, at('1.2.3'))).toEqual([
      'link ../docs/adr/9999-gone.md opens no file in the repo',
    ]);
    expect(skillLinkProblems('# no frontmatter\n', PACKAGE_ROOT, at('1.2.3'))).toEqual([
      'SKILL.md: no frontmatter',
    ]);
  });
});

describe('archeion skill', () => {
  it('writes the shared folder only, when the repo has no sign of Claude Code', () => {
    const root = repo();
    const out = installSkill(root, { source: SOURCE, info: at('1.0.0') });
    expect(out).toEqual([
      { kind: 'installed', file: SHARED, why: 'the shared folder of the Agent Skills standard' },
    ]);
    expect(versionOf(read(root, SHARED))).toBe('1.0.0');
    expect(existsSync(join(root, CLAUDE))).toBe(false);
  });

  it('also writes Claude Code’s folder when it finds .claude/ or CLAUDE.md', () => {
    const a = repo();
    mkdirSync(join(a, '.claude'));
    expect(
      installSkill(a, { source: SOURCE, info: at('1.0.0') }).map((o) => [o.file, o.why]),
    ).toEqual([
      [SHARED, 'the shared folder of the Agent Skills standard'],
      [CLAUDE, 'found .claude/'],
    ]);
    const b = repo();
    writeFileSync(join(b, 'CLAUDE.md'), '# notes\n');
    expect(installSkill(b, { source: SOURCE, info: at('1.0.0') })[1]).toMatchObject({
      file: CLAUDE,
      why: 'found CLAUDE.md',
    });
    expect(read(b, CLAUDE)).toBe(read(b, SHARED));
  });

  it('leaves an identical copy alone', () => {
    const root = repo();
    installSkill(root, { source: SOURCE, info: at('1.0.0') });
    expect(installSkill(root, { source: SOURCE, info: at('1.0.0') })[0]!.kind).toBe('unchanged');
  });

  it('replaces a copy nobody edited: an upgrade', () => {
    const root = repo();
    installSkill(root, { source: SOURCE, info: at('1.0.0') });
    expect(installSkill(root, { source: SOURCE, info: at('1.1.0') })[0]).toMatchObject({
      kind: 'updated',
      from: '1.0.0',
    });
    expect(versionOf(read(root, SHARED))).toBe('1.1.0');
  });

  it('refuses an edited copy, writes nothing anywhere, and replaces it with force', () => {
    const root = repo();
    mkdirSync(join(root, '.claude'));
    installSkill(root, { source: SOURCE, info: at('1.0.0') });
    const edited = read(root, CLAUDE).replace('# Archeion', '# Archeion, our way');
    writeFileSync(join(root, CLAUDE), edited);
    const out = installSkill(root, { source: SOURCE, info: at('1.1.0') });
    expect(out.find((o) => o.kind === 'refused')).toEqual({
      kind: 'refused',
      file: CLAUDE,
      why: 'found .claude/',
      reason: 'it was edited after archeion skill wrote it',
    });
    expect(versionOf(read(root, SHARED))).toBe('1.0.0');
    expect(read(root, CLAUDE)).toBe(edited);
    const forced = installSkill(root, { source: SOURCE, info: at('1.1.0'), force: true });
    expect(forced.map((o) => o.kind)).toEqual(['updated', 'overwritten']);
    expect(versionOf(read(root, CLAUDE))).toBe('1.1.0');
  });

  it('refuses a copy it never wrote', () => {
    const root = repo();
    mkdirSync(join(root, '.agents/skills/archeion'), { recursive: true });
    writeFileSync(join(root, SHARED), '---\nname: archeion\ndescription: x\n---\n');
    expect(installSkill(root, { source: SOURCE, info: at('1.0.0') })[0]).toMatchObject({
      kind: 'refused',
      reason: "it wasn't written by archeion skill",
    });
  });

  it('writes only the folder --dir names, relative to the repo root', () => {
    const root = repo();
    mkdirSync(join(root, '.claude'));
    const out = installSkill(root, { source: SOURCE, info: at('1.0.0'), dir: 'tools/skills' });
    expect(out).toEqual([
      { kind: 'installed', file: 'tools/skills/archeion/SKILL.md', why: '--dir' },
    ]);
    expect(existsSync(join(root, SHARED))).toBe(false);
    expect(existsSync(join(root, CLAUDE))).toBe(false);
  });
});

describe('the skill command line', () => {
  afterEach(() => vi.restoreAllMocks());

  it('installs from the repo root, without an Archeion folder', async () => {
    const root = repo();
    execFileSync('git', ['init', '-q'], { cwd: root });
    mkdirSync(join(root, 'sub'));
    vi.spyOn(process, 'cwd').mockReturnValue(join(root, 'sub'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(await run(['skill'])).toBe(0);
    expect(existsSync(join(root, SHARED))).toBe(true);
    expect(log.mock.calls.flat().join('\n')).toContain(`archeion skill installed ${SHARED}`);
  });

  it('exits 1 on a refusal and 2 on --root', async () => {
    const root = repo();
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    mkdirSync(join(root, '.agents/skills/archeion'), { recursive: true });
    writeFileSync(join(root, SHARED), 'hand-written\n');
    expect(await run(['skill'])).toBe(1);
    expect(err.mock.calls.flat().join('\n')).toContain(`refused ${SHARED}`);
    expect(await run(['skill', '--root', '.'])).toBe(2);
  });
});

/** Runs `archeion skill` in a folder that isn't a git repo, and restores the spies. */
const printIn = async (root: string, args: string[]) => {
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  const code = await run(['skill', ...args]);
  const res = { code, out: out.mock.calls.flat().join(''), err: err.mock.calls.flat().join('\n') };
  vi.restoreAllMocks();
  return res;
};
const headings = (text: string): string[] => text.match(/^##+ .+$/gm) ?? [];
const nonEmptyLines = (text: string) => text.split('\n').filter((l) => l !== '');
const skillLine = (start: string) => SOURCE.split('\n').find((l) => l.startsWith(start));

describe('archeion skill --print (ADR 0013, decision 6)', () => {
  const PRINTED_HEADINGS = {
    init: ['## init, step by step', '### The CI workflow', '## Working in parallel'],
    migrate: ['## Moving to a new format'],
  };
  const MOVED = Object.values(PRINTED_HEADINGS).flat();

  it.each(PRINT_NAMES)('prints the sections of %s, and writes nothing', async (name) => {
    const root = repo();
    const { code, out } = await printIn(root, ['--print', name]);
    expect(code).toBe(0);
    expect(headings(out)).toEqual(PRINTED_HEADINGS[name]);
    expect(out).toBe(printedSkill(name));
    expect(readdirSync(root)).toEqual([]);
  });

  it('prints each section whole: every line of the file from its first section, once', () => {
    const source = readText(ON_REQUEST_SOURCE);
    expect(PRINT_NAMES.flatMap((n) => nonEmptyLines(printedSkill(n)))).toEqual(
      nonEmptyLines(source.slice(source.indexOf('\n## '))),
    );
  });

  // An outline, not the text: it notices a step, a bullet or a paragraph that goes missing.
  // When a section gains or loses a line on purpose, change its count here.
  it('keeps every heading and numbered step, and the lines of each section', () => {
    const sections = PRINT_NAMES.flatMap((n) => printedSkill(n).split(/^(?=##+ )/m)).filter((s) =>
      s.startsWith('#'),
    );
    const outline = sections.map((s) => {
      const [heading, ...body] = nonEmptyLines(s);
      const steps = body.flatMap((l) => /^\d+\. \*\*.*?\*\*/.exec(l)?.[0] ?? []);
      return { heading, lines: body.length, steps };
    });
    expect(outline).toEqual([
      {
        heading: '## init, step by step',
        lines: 16,
        steps: [
          '1. **Find the ADRs.**',
          '2. **Run `archeion triage --json`.**',
          '3. **Read every ADR in full,**',
          '4. **Propose concepts:**',
          '5. **Extract the rules**',
          '6. **Run `archeion build`, then `archeion check`,**',
          '7. **Show the counts**',
          '8. **Ask before adding `Rules:` lines**',
          '9. **Ask: one PR for everything, or one PR per concept?**',
          '10. **Commit the work on the PR branch, then run `archeion check --record`**',
        ],
      },
      { heading: '### The CI workflow', lines: 32, steps: [] },
      { heading: '## Working in parallel', lines: 1, steps: [] },
      {
        heading: '## Moving to a new format',
        lines: 16,
        steps: [
          '1. **On a clean tree, run `archeion migrate --json`.**',
          '2. **Commit what it wrote**',
          '3. **Fix each `todo` item, by its id.**',
          '4. **Run `archeion build`, then `archeion migrate --json` again.**',
        ],
      },
    ]);
  });

  it('is listed in docs/cli.md, with each name it takes', () => {
    const docs = readText(join(PACKAGE_ROOT, 'docs/cli.md'));
    const row = docs.split('\n').find((l) => l.startsWith('| `skill` |'));
    expect(row).toContain('`--print <name>`');
    for (const name of PRINT_NAMES) expect(row).toContain(`\`${name}\``);
  });

  it.each(['update', 'toString', ''])('exits 2 on the unknown name "%s"', async (name) => {
    const res = await printIn(repo(), [`--print=${name}`]);
    expect(res).toMatchObject({ code: 2, out: '' });
    expect(res.err).toContain(`--print takes init or migrate, not "${name}"`);
  });

  it.each([[['--print']], [['--print', 'init', '--force']], [['--print', 'init', '--dir', 'x']]])(
    'exits 2 on %j, and writes nothing',
    async (args) => {
      const root = repo();
      expect(await printIn(root, args)).toMatchObject({ code: 2, out: '' });
      expect(readdirSync(root)).toEqual([]);
    },
  );

  it('fails when the source has lost a section', () => {
    expect(() => printedSkill('migrate', '## init, step by step\n\nx\n')).toThrow(
      'on-request.md: no "## Moving to a new format" section',
    );
  });

  it('leaves SKILL.md without those sections, telling init and migrate to run it first', () => {
    for (const h of MOVED) expect(headings(SOURCE)).not.toContain(h);
    expect(skillLine('- **`/archeion init`**')).toContain(
      'once the versions match, start by running `archeion skill --print init`',
    );
    expect(skillLine('| `archeion migrate')).toContain(
      'First run `archeion skill --print migrate`',
    );
    const first = skillLine('**First step of `init`, `update` and `migrate`:**');
    expect(first).toContain(
      "`update`'s opening command prints both, the others run `archeion --version`",
    );
  });

  it("points an update at the migrate steps, and at no step or section that isn't there", () => {
    expect(SOURCE).toContain(
      '**When a note says `format <n>: run archeion migrate`, or `archeion migrate` left a to-do,** first run `archeion skill --print migrate`',
    );
    expect(SOURCE).not.toMatch(/init step \d/);
    for (const h of MOVED) expect(SOURCE).not.toContain(h.replace(/^#+ /, ''));
  });

  it("has no relative link and doesn't point at Archeion's own ADRs", () => {
    const source = readText(ON_REQUEST_SOURCE);
    expect(source.match(RELATIVE_LINK)).toBeNull();
    expect(source).not.toContain('docs/adr/0');
  });

  it('is not installed: archeion skill writes SKILL.md alone', () => {
    const root = repo();
    installSkill(root, { source: SOURCE, info: at('1.0.0') });
    expect(readdirSync(join(root, '.agents/skills/archeion'))).toEqual(['SKILL.md']);
  });

  // `npm pack` runs prepack, so this also rebuilds this repo's git-ignored dist/.
  it('prints the same from the packed package', { timeout: 120_000 }, () => {
    const dir = repo();
    const env = {
      ...process.env,
      npm_config_cache: join(dir, 'cache'),
      npm_config_update_notifier: 'false',
    };
    execFileSync('npm', ['pack', '--pack-destination', dir], {
      cwd: PACKAGE_ROOT,
      env,
      stdio: 'pipe',
    });
    const tgz = readdirSync(dir).find((f) => f.endsWith('.tgz'))!;
    execFileSync('tar', ['-xzf', tgz], { cwd: dir });
    const skill = (...args: string[]) =>
      execFileSync(process.execPath, ['package/bin/archeion.js', 'skill', ...args], {
        cwd: dir,
        encoding: 'utf8',
      });
    for (const name of PRINT_NAMES) expect(skill('--print', name)).toBe(printedSkill(name));
    skill('--dir', 'skills');
    expect(readdirSync(join(dir, 'skills/archeion'))).toEqual(['SKILL.md']);
  });
});

describe('the notice in archeion check', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('notes a copy in the default folders that names another version, and passes', async () => {
    const root = repo();
    mkdirSync(join(root, '.claude'));
    installSkill(root, { source: SOURCE, info: at('0.0.1') });
    expect(skillNotes(root, '0.0.1')).toEqual([]);
    expect(skillNotes(root, '0.0.2')).toEqual([
      `${SHARED} is the skill from Archeion 0.0.1, and the CLI is 0.0.2; run archeion skill to update it`,
      `${CLAUDE} is the skill from Archeion 0.0.1, and the CLI is 0.0.2; run archeion skill to update it`,
    ]);

    const demo = mkdtempSync(join(tmpdir(), 'archeion-skill-check-'));
    cpSync(join(import.meta.dirname, '../fixtures/demo'), demo, { recursive: true });
    installSkill(demo, { source: SOURCE, info: at('0.0.1') });
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.spyOn(process, 'cwd').mockReturnValue(demo);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(await run(['check'])).toBe(0);
    expect(log.mock.calls.flat().join('\n')).toContain(
      `note    ${SHARED} is the skill from Archeion 0.0.1`,
    );
  });
});

const OPENING = {
  cli: '1.2.3',
  folder: '.archeion',
  config: {},
  state: { commit: 'abc1234', date: '2026-12-01' },
};

/** The one fenced command in the skill that holds `what`. */
function commandWith(what: string): string {
  const found = [...SOURCE.matchAll(/^ *```sh\n(.*?)\n *```$/gms)]
    .map((m) => m[1]!.trim())
    .filter((c) => c.includes(what));
  expect(found).toHaveLength(1);
  return found[0]!;
}

const decided = (id: string, ref: string) => ({
  id,
  events: [{ type: 'decided', date: '2026-11-03', ref, why: 'x' }],
});

describe("the skill's update steps (ADR 0012)", () => {
  const update = SOURCE.slice(SOURCE.indexOf('## update'), SOURCE.indexOf('## Writing rules'));
  const step1 = update.slice(update.indexOf('1. '), update.indexOf('2. **'));

  it('opens update with triage --json --changed, and starts init from the full output', () => {
    expect(step1).toContain('1. **Open with this one command,** as your whole first call.');
    expect(commandWith('triage')).toContain('triage --json --changed');
    expect(printedSkill('init')).toContain('2. **Run `archeion triage --json`.**');
  });

  it('reads every part of the list, the rules lines too (question 240, cmd.update-read-whole-list)', () => {
    expect(step1).toContain(
      'If the harness moves it to a file, read that by line ranges, one item a line. Read every part, the `rules` lines too.',
    );
  });

  it('stops early on earlyStop, and runs in full when check --record fails (cmd.update-early-stop, cmd.update-early-stop-fallback)', () => {
    expect(step1).toContain(
      '**When `earlyStop` is `true`, stop early:** run `archeion check --record`, commit only `state.json` and open one PR, as in step 3.',
    );
    expect(step1).toContain('If that `check --record` fails, run the update in full.');
  });

  it('names only fields the version 3 JSON has', () => {
    const ADR = '# ADR 0001: A\n\n## Decision\n\n### 1. A\n\nSay `1`.\n\nRules: `a.b`\n';
    const list = triageChanged({
      adrDir: 'docs/adr',
      names: NO_NAMES,
      rulesLinesFrom: '9999',
      rules: [],
      files: [{ path: 'docs/adr/0001-a.md', base: ADR, head: ADR.replace('`1`', '`2`') }],
      base: { commit: 'abc1234', name: 'abc1234' },
      notes: [],
    });
    const t = changedJson(list, OPENING);
    for (const k of ['earlyStop', 'rules', 'adrs', 'base', 'work']) expect(t).toHaveProperty(k);
    // The unit's text is on its item in `work`, as a line diff (question 219 (a)).
    for (const k of ['textAtBase', 'textNow']) expect(JSON.stringify(t)).not.toContain(k);
    expect(t.work[1]).toHaveProperty('diff');
    for (const k of ['earlyStop', '`rules`', '`work`', '"acceptance": true'])
      expect(step1).toContain(k);
    for (const k of ['textAtBase', 'textNow']) expect(SOURCE).not.toContain(k);
  });

  it('repoints, not closes, a deleted ADR whose decisions an added ADR holds (question 229)', () => {
    // A renumber git reads as a delete and an add has no repoint items (question 232).
    expect(update).toContain(
      '**When an ADR file is deleted** and an added ADR holds its decisions, repoint the refs there.',
    );
  });

  it('names only work-list fields the built output has (cmd.skill-triage)', () => {
    const A = '# ADR 0001: A\n\n## Context\n\nOld.\n\n## Decision\n\n### 1. A\n\nSay `1`.\n';
    const B = '# ADR 0002: B\n\n## Decision\n\n### 1. B\n\nSay `b`.\n';
    const list = triageChanged({
      adrDir: 'docs/adr',
      names: NO_NAMES,
      rulesLinesFrom: '9999',
      rules: [decided('a.one', 'adr/0001#1-a'), decided('b.one', 'adr/0002#1-b')],
      files: [
        {
          path: 'docs/adr/0001-a.md',
          base: A,
          head: A.replace('Old.', 'New.').replace('`1`.', '`2`.\n\nRules: (bears on) `a.one`'),
        },
        { path: 'docs/adr/0002-b.md', base: B, head: undefined },
        { path: 'docs/adr/0003-b.md', base: undefined, head: B },
      ],
      base: { commit: 'abc1234', name: 'abc1234' },
      notes: [],
      work: {
        ...NO_FACTS,
        renames: new Map([['docs/adr/0002-b.md', 'docs/adr/0003-b.md']]),
        commits: new Map([
          [
            'aaaaaaaaaaaa',
            {
              date: '2026-12-01',
              subject: 'x',
              pr: null,
              files: Array.from({ length: 21 }, (_, i) => `f${i}`),
            },
          ],
        ]),
        byFile: new Map([['docs/adr/0001-a.md', ['aaaaaaaaaaaa']]]),
        conceptOf: new Map([['a.one', 'a']]),
        repoints: [
          {
            rule: 'b.one',
            event: { index: 0, type: 'decided', date: '2026-11-03' },
            ref: 'adr/0002#1-b',
            to: 'adr/0003-b#1-b',
            deleted: false,
          },
        ],
      },
    });
    const t = changedJson(list, OPENING);
    const keys = new Set([
      ...Object.keys(t),
      ...t.adrs.flatMap((a) => a.units.flatMap((u) => Object.keys(u))),
      ...Object.values(t.commits).flatMap((c) => Object.keys(c)),
      ...t.work.flatMap((w) => Object.keys(w)),
      ...Object.keys(t.conventions).map((k) => `conventions.${k}`),
    ]);
    const named = [
      'work',
      'rules',
      'candidates',
      'concepts',
      'suggested',
      'commits',
      'conventions',
      'adrs',
      'cite',
      'cli',
      'folder',
      'config',
      'state',
      'anchor',
      'bearsOn',
      'facts',
      'events',
      'ref',
      'to',
      'deleted',
      'renamedFrom',
      'renamedTo',
      'conventions.target',
    ];
    for (const k of named) {
      expect(update).toContain(`\`${k}\``);
      expect(keys).toContain(k);
    }
    // The other way: each field-like name in step 1's work-list paragraph and in step 2's
    // repoint paragraph is in the output, apart from change kinds, event types and rule fields.
    const values = new Set<string>([
      ...EVENT_TYPES,
      'cosmetic',
      'reworded',
      'changed',
      'added',
      'status',
      'null',
      'skill',
      'archeion.json',
      'state.json',
      'true',
      'supersededBy',
    ]);
    const paragraphs = [
      step1.slice(0, step1.indexOf('**When `earlyStop`')),
      update.slice(update.indexOf('`superseded` needs'), update.indexOf('**Check the code')),
    ];
    const fieldLike = paragraphs
      .flatMap((p) => [...p.matchAll(/`([a-z][A-Za-z]*(?:\.[a-z][A-Za-z]*)?)`/g)].map((m) => m[1]!))
      .filter((k) => !values.has(k));
    expect(fieldLike.length).toBeGreaterThan(10);
    for (const k of fieldLike) expect(keys).toContain(k);
  });
});

/**
 * A repo with the skill installed at 1.2.3, and a stand-in on the PATH for `npx` that logs how it
 * was called. Its `build` writes a README from the ADRs' headings and the rules, and the folder's
 * `.gitignore` when it's missing, as the real one does. Its `check` writes `state.json`. The command
 * named in a file called `fail` exits 1.
 */
function shellIn(shell: string, folder = '.archeion') {
  const root = repo();
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const log = join(root, 'log');
  writeFileSync(log, '');
  writeFileSync(
    join(bin, 'npx'),
    `#!/bin/sh
echo "npx $*" >> "${log}"
shift
[ ! -f fail ] || [ "$1" != "$(cat fail)" ] || exit 1
case $1 in
  triage) echo "{}" ;;
  build)
    { grep -h '^#' adr/*.md; cat "${folder}"/rules/*.json; } > "${folder}/rules/README.md"
    [ -f "${folder}/.gitignore" ] || echo "web/" > "${folder}/.gitignore" ;;
  check) echo "$*" >> "${folder}/state.json" ;;
esac
`,
    { mode: 0o755 },
  );
  installSkill(root, { source: SOURCE, info: at('1.2.3') });
  mkdirSync(join(root, folder, 'rules'), { recursive: true });
  return {
    root,
    calls: () => nonEmptyLines(read(root, 'log')),
    sh: (command: string) => {
      const env = { ...process.env, PATH: `${bin}:${process.env['PATH']}` };
      const r = spawnSync(shell, ['-c', command], { cwd: root, env, encoding: 'utf8' });
      return { code: r.status, out: r.stdout };
    },
  };
}

/** What the opening prints: the versions, the form it picked and the list. */
const opened = (cli: string) => `skill 1.2.3\n${process.version}\n${cli}\n{}\n`;

const signedOff = (message: string) => `${message}\n\nSigned-off-by: Test <test@example.com>`;

describe("the update's opening and closing commands (ADR 0013, decision 5)", () => {
  const opening = commandWith('triage').replace("<this skill's folder>", '.agents/skills/archeion');
  const closing = commandWith('check --record');

  it.each(['sh', 'bash'])(
    "opens in %s with the version in the installed copy, and the repo's install when there is one, and prints which (cmd.update-opening)",
    (shell) => {
      const { root, calls, sh } = shellIn(shell);
      expect(sh(opening)).toEqual({ code: 0, out: opened('npx @sabbz/archeion@1.2.3') });
      expect(calls()).toEqual(['npx @sabbz/archeion@1.2.3 triage --json --changed']);
      mkdirSync(join(root, 'node_modules/@sabbz/archeion'), { recursive: true });
      expect(sh(opening)).toEqual({ code: 0, out: opened('npx archeion') });
      expect(calls().slice(1)).toEqual(['npx archeion triage --json --changed']);
    },
  );

  it('opens nothing when the copy has no version, or is not there (cmd.update-opening)', () => {
    const { root, calls, sh } = shellIn('sh');
    writeFileSync(join(root, SHARED), SOURCE);
    expect(sh(opening)).toEqual({ code: 1, out: 'skill \n' });
    expect(sh(opening.replace('.agents', '.claude'))).toEqual({ code: 1, out: 'skill \n' });
    expect(calls()).toEqual([]);
  });

  const CLI = 'npx @sabbz/archeion@1.2.3';

  /** A repo with a registry in step, and someone else's work staged, to run the closing in. */
  const closeIn = (
    o: {
      shell?: string;
      folder?: string;
      named?: string;
      stateTracked?: boolean;
      ignoreTracked?: boolean;
    } = {},
  ) => {
    const { shell = 'sh', folder = '.archeion', named = '' } = o;
    const { stateTracked = true, ignoreTracked = true } = o;
    const { root, calls, sh } = shellIn(shell, folder);
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    const write = (path: string, text: string) => writeFileSync(join(root, path), text);
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    mkdirSync(join(root, 'adr'));
    write(`${folder}/rules/a.json`, '[]\n');
    write(`${folder}/state.json`, '{}\n');
    write('adr/1.md', '# old\n');
    write('README.md', 'old\n');
    sh(`${CLI} build`);
    writeFileSync(join(root, 'log'), '');
    if (ignoreTracked) git('add', `${folder}/.gitignore`);
    else rmSync(join(root, folder, '.gitignore'));
    git('add', `${folder}/rules`, 'adr', 'README.md');
    if (stateTracked) git('add', `${folder}/state.json`);
    git('commit', '-q', '-m', 'start');
    // Someone else's work: a new file and an edit, both staged. And the agent's own scratch notes.
    write('notes.txt', 'theirs\n');
    write('README.md', 'theirs\n');
    git('add', 'notes.txt', 'README.md');
    write('pr-body.md', 'scratch\n');
    const line = closing
      .replace('"<folder>/rules"', `"<folder>/rules"${named}`)
      .replaceAll('<folder>', folder)
      .replaceAll('<version>', '1.2.3');
    expect(line.split("'<message>'")).toHaveLength(3);
    const log = (range: string) =>
      nonEmptyLines(
        git('log', '--topo-order', '--no-renames', '--format=# %s', '--name-only', range),
      );
    const start = git('rev-parse', 'HEAD').trim();
    return {
      root,
      git,
      write,
      calls,
      run: (rules = 'rules', state = 'state') =>
        sh(line.replace('<message>', rules).replace('<message>', state)).code,
      hook: (name: string, body: string) => {
        mkdirSync(join(root, '.git/hooks'), { recursive: true });
        const path = join(root, '.git/hooks', name);
        writeFileSync(path, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
        return path;
      },
      /** `archeion <command>` fails while this is set. */
      failOn: (command: string) => write('fail', command),
      log: () => log(`${start}..HEAD`),
      staged: () => nonEmptyLines(git('diff', '--cached', '--name-only')),
      unstaged: () => nonEmptyLines(git('diff', '--name-only')),
    };
  };
  const THEIRS = ['README.md', 'notes.txt'];
  const CLI_CALLS = [`${CLI} build`, `${CLI} check --record`];
  const RULES_COMMIT = ['# rules', '.archeion/rules/README.md', '.archeion/rules/a.json'];
  const STATE_COMMIT = ['# state', '.archeion/state.json'];
  /** Nothing of the update is left, and nothing of theirs is taken. */
  const expectOnlyTheirsLeft = (c: ReturnType<typeof closeIn>) => {
    expect(c.staged()).toEqual(THEIRS);
    expect(c.unstaged()).toEqual([]);
  };

  it.each(['sh', 'bash'])(
    'closes in %s with the rules, new files too, then only state.json, and leaves what someone else staged (cmd.update-closing)',
    (shell) => {
      const c = closeIn({ shell });
      c.write('.archeion/rules/a.json', '[1]\n');
      c.write('.archeion/rules/new.json', '[]\n');
      expect(c.run()).toBe(0);
      expect(c.calls()).toEqual(CLI_CALLS);
      expect(c.log()).toEqual([...STATE_COMMIT, ...RULES_COMMIT, '.archeion/rules/new.json']);
      expectOnlyTheirsLeft(c);
    },
  );

  it('commits the other files it is given with the rules, in a folder with a space in its path (cmd.update-closing)', () => {
    const c = closeIn({ folder: 'tools/my registry', named: ' adr/1.md' });
    c.write('adr/1.md', '# new\n');
    expect(c.run()).toBe(0);
    expect(c.log()).toEqual([
      '# state',
      'tools/my registry/state.json',
      '# rules',
      'adr/1.md',
      'tools/my registry/rules/README.md',
    ]);
    expectOnlyTheirsLeft(c);
  });

  it("commits both sides of an ADR's move, given its folder (cmd.update-closing)", () => {
    const c = closeIn({ named: ' adr' });
    c.git('mv', 'adr/1.md', 'adr/2.md');
    c.write('.archeion/rules/a.json', '[1]\n');
    expect(c.run()).toBe(0);
    expect(c.log()).toEqual([...STATE_COMMIT, ...RULES_COMMIT, 'adr/1.md', 'adr/2.md']);
    expectOnlyTheirsLeft(c);
  });

  it('commits only state.json when nothing changed, and the README too when only build changed it (cmd.update-closing)', () => {
    const none = closeIn();
    expect(none.run()).toBe(0);
    expect(none.log()).toEqual(STATE_COMMIT);
    expectOnlyTheirsLeft(none);
    const readme = closeIn();
    readme.write('adr/1.md', '# a new heading\n');
    readme.git('commit', '-q', '-m', 'adr', 'adr/1.md');
    expect(readme.run()).toBe(0);
    expect(readme.log()).toEqual([
      ...STATE_COMMIT,
      '# rules',
      '.archeion/rules/README.md',
      '# adr',
      'adr/1.md',
    ]);
    expectOnlyTheirsLeft(readme);
  });

  it.each([
    ['build', [`${CLI} build`], []],
    ['check', CLI_CALLS, RULES_COMMIT],
  ])(
    'stops when %s fails, and closes in full when run again with no new edit (cmd.update-closing)',
    (command, calls, log) => {
      const c = closeIn();
      c.write('.archeion/rules/a.json', '[1]\n');
      c.failOn(command);
      expect(c.run()).toBe(1);
      expect(c.calls()).toEqual(calls);
      expect(c.log()).toEqual(log);
      c.failOn('');
      expect(c.run()).toBe(0);
      expect(c.log()).toEqual([...STATE_COMMIT, ...RULES_COMMIT]);
      expectOnlyTheirsLeft(c);
    },
  );

  it.each([
    ['rules', 'exit 1', [`${CLI} build`], []],
    ['state', '! git diff --cached --quiet -- .archeion/rules', CLI_CALLS, RULES_COMMIT],
  ])(
    'stops when git refuses the %s commit, and closes in full when run again with no new edit (cmd.update-closing)',
    (_, hook, calls, log) => {
      const c = closeIn();
      c.write('.archeion/rules/a.json', '[1]\n');
      const path = c.hook('pre-commit', hook);
      expect(c.run()).toBe(1);
      expect(c.calls()).toEqual(calls);
      expect(c.log()).toEqual(log);
      rmSync(path);
      expect(c.run()).toBe(0);
      expect(c.log()).toEqual([...STATE_COMMIT, ...RULES_COMMIT]);
      expectOnlyTheirsLeft(c);
    },
  );

  it('stops when git refuses the commit of an ADR and no rule changed (cmd.update-closing)', () => {
    const c = closeIn({ named: ' adr/1.md' });
    c.write('adr/1.md', '# old\n\nReworded.\n');
    const path = c.hook('pre-commit', 'exit 1');
    expect(c.run()).toBe(1);
    expect(c.calls()).toEqual([`${CLI} build`]);
    rmSync(path);
    expect(c.run()).toBe(0);
    expect(c.log()).toEqual([...STATE_COMMIT, '# rules', 'adr/1.md']);
    expectOnlyTheirsLeft(c);
  });

  it.each(['', '[1]\n'])(
    "commits the folder's .gitignore when build has just written it, with a rule change or without (cmd.update-closing)",
    (rules) => {
      const c = closeIn({ ignoreTracked: false });
      if (rules) c.write('.archeion/rules/a.json', rules);
      expect(c.run()).toBe(0);
      const changed = rules ? RULES_COMMIT.slice(1) : [];
      expect(c.log()).toEqual([...STATE_COMMIT, '# rules', '.archeion/.gitignore', ...changed]);
      expectOnlyTheirsLeft(c);
      expect(c.git('ls-files', '--others', '.archeion')).toBe('');
    },
  );

  it("commits the folder's .gitignore on the second run, when git refused the first (cmd.update-closing)", () => {
    const c = closeIn({ ignoreTracked: false });
    const path = c.hook('pre-commit', 'exit 1');
    expect(c.run()).toBe(1);
    rmSync(path);
    expect(c.run()).toBe(0);
    expect(c.log()).toEqual([...STATE_COMMIT, '# rules', '.archeion/.gitignore']);
    expectOnlyTheirsLeft(c);
  });

  it('gives no command to copy that runs a bare archeion (cmd.skill-runs-cli)', () => {
    for (const command of [opening, closing]) {
      expect(command).not.toMatch(/(?:^|[&;|{] *)archeion /m);
      expect(command).not.toContain('npx archeion');
    }
    expect(SOURCE).toContain('Otherwise never run `npx archeion`');
    expect(SOURCE).toContain('Use `npx archeion` if the opening printed it.');
  });

  it('commits a new state.json, and none after a failed check (cmd.update-closing)', () => {
    const c = closeIn({ stateTracked: false });
    c.write('.archeion/rules/a.json', '[1]\n');
    c.failOn('check');
    expect(c.run()).toBe(1);
    expect(c.log()).toEqual(RULES_COMMIT);
    c.failOn('');
    expect(c.run()).toBe(0);
    expect(c.log()).toEqual([...STATE_COMMIT, ...RULES_COMMIT]);
    expectOnlyTheirsLeft(c);
  });

  it.each([
    ['a prefix', 'grep -Eq \'^(docs|chore): \' "$1"', 'docs: rules', 'chore: state'],
    ['a sign-off', 'grep -q \'^Signed-off-by: \' "$1"', ...['rules', 'state'].map(signedOff)],
  ])(
    'takes messages of its own for both commits, in a repo that wants %s (cmd.update-closing)',
    (_, hook, rules = '', state = '') => {
      const c = closeIn();
      c.write('.archeion/rules/a.json', '[1]\n');
      c.hook('commit-msg', hook);
      expect(c.run()).toBe(1);
      expect(c.run(rules)).toBe(1);
      expect(c.run(rules, state)).toBe(0);
      expect(nonEmptyLines(c.git('log', '-2', '--format=%B'))).toEqual(
        nonEmptyLines(`${state}\n${rules}`),
      );
      expectOnlyTheirsLeft(c);
    },
  );

  it('keeps the backticks of a message as they are (cmd.update-closing)', () => {
    const c = closeIn();
    c.write('.archeion/rules/a.json', '[1]\n');
    expect(c.run('amend `cmd.one`', 'record `HEAD`')).toBe(0);
    expect(c.git('log', '-2', '--format=%s')).toBe('record `HEAD`\namend `cmd.one`\n');
  });

  it('says what to name in the closing, how to word its messages, and to run it whole again after a failure (cmd.update-closing)', () => {
    expect(SOURCE).toContain(
      'After `"<folder>/rules"`, name any other file you edited (an ADR; its old and new folder, if moved).',
    );
    expect(SOURCE).toContain(
      "Both messages follow the repo's commit rules (sign-off too). If it stops, fix that and run it all again.",
    );
  });

  it('keeps the PR body and scratch notes out of the commits', () => {
    expect(SOURCE).toContain('Never commit a PR body or scratch notes');
  });

  it('sends the agent through the added lines one by one before it weighs each fact (cmd.update-each-fact)', () => {
    expect(SOURCE).toContain(
      "Take the diff's added lines one by one, lists and tables too: each fact is its own rule or a PR body line. For each fact the item adds or changes:",
    );
  });

  it('bounds the code check by the files the list names, and sends no one to git for more (cmd.update-work-reads)', () => {
    expect(SOURCE).toContain(
      'the files their commits touched, and one search per value they name. A fact must be true **today**',
    );
    expect(SOURCE).not.toContain('moreFiles');
  });
});

describe('updates in the session that edited the ADR (ADR 0012, cmd.update-in-session)', () => {
  const description = /^description: (.*)$/m.exec(SOURCE)?.[1] ?? '';

  it('invites that session in the one-line description', () => {
    expect(description).toContain(
      'After you edit an ADR in a repo with an Archeion registry, use it to update the rules in the same session and PR.',
    );
    expect(SOURCE.split('\n---\n')[0]).toMatch(/^---\nname: archeion\ndescription: [^\n]+$/);
  });

  it('asks before it commits the ADR edit, puts the rule changes in that PR, and keeps /archeion update as the catch-up', () => {
    const update = SOURCE.slice(SOURCE.indexOf('## update'), SOURCE.indexOf('1. **Open'));
    expect(update).toContain('**In the session that edits an ADR,**');
    expect(update).toContain(
      'ask, then commit the edit on a branch and run these steps there: everything goes in the PR with the edit, never a second one.',
    );
    expect(update).toContain('Without a yes, leave it:');
    expect(update).toContain(
      '`/archeion update` catches up on edits made by hand or in another session.',
    );
  });
});

describe("the skill's size (ADR 0013, decision 6)", () => {
  it('stays at 18,500 bytes or fewer, with LF line ends; the printed text has no cap', () => {
    expect(Buffer.byteLength(SOURCE, 'utf8')).toBeLessThanOrEqual(18_500);
  });
});
