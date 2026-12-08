import { execFileSync } from 'node:child_process';
import {
  realpathSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.ts';
import { BOARD_DIR } from './build.ts';
import { findHome, findMarkers, openWorkspace } from './config.ts';
import { rulesIn } from './registry.ts';
import { listenFrom, serve } from './serve.ts';
import { packageInfo } from './skill.ts';

const FIXTURE = join(import.meta.dirname, '../fixtures/demo');

/** A copy of the demo repo in a temp folder, as its own git repo. */
function demo(): string {
  const root = mkdtempSync(join(tmpdir(), 'archeion-cli-'));
  cpSync(FIXTURE, root, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: root });
  return root;
}

describe('finding the Archeion folder', () => {
  it('prefers .archeion/, then the one archeion.json in the repo, and --root over both', () => {
    const root = demo();
    expect(findHome(root)).toBe(join(root, '.archeion'));
    const other = join(root, 'docs/decisions');
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'archeion.json'), '{}');
    expect(findHome(root)).toBe(join(root, '.archeion'));
    expect(findHome(root, other)).toBe(other);
  });

  it("takes the repo from --root, not from where the command runs, so it reads that repo's ADRs", () => {
    const here = demo();
    const there = demo();
    const ws = openWorkspace(here, join(there, '.archeion'));
    expect(realpathSync(ws.repoRoot)).toBe(realpathSync(there));
    expect(ws.home).toBe(join(there, '.archeion'));
    expect(realpathSync(openWorkspace(here).repoRoot)).toBe(realpathSync(here));
  });

  it('names both folders when there are two and no .archeion/', () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-two-'));
    for (const d of ['a', 'b']) {
      mkdirSync(join(root, d));
      writeFileSync(join(root, d, 'archeion.json'), '{}');
    }
    expect(findMarkers(root)).toHaveLength(2);
    expect(() => findHome(root)).toThrow(/more than one archeion\.json in this repo \(a, b\)/);
  });

  it('tells the user to run init when there is none', () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-none-'));
    expect(() => findHome(root)).toThrow(/run \/archeion init/);
  });

  it('skips node_modules', () => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-nm-'));
    mkdirSync(join(root, 'node_modules/x'), { recursive: true });
    writeFileSync(join(root, 'node_modules/x/archeion.json'), '{}');
    expect(findMarkers(root)).toEqual([]);
  });
});

function quiet(): void {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
}

/** Rewrites every Markdown and JSON file under `dir` with CRLF line endings, as a Windows checkout does. */
function toCrlf(dir: string): void {
  for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile() || !/\.(md|json)$/.test(e.name)) continue;
    const p = join(e.parentPath, e.name);
    writeFileSync(p, readFileSync(p, 'utf8').replace(/\r?\n/g, '\r\n'));
  }
}

describe('the command line', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('rejects an unknown flag on every command with exit code 2', async () => {
    quiet();
    process.chdir(demo());
    const codes = await Promise.all(
      ['serve', 'build', 'check', 'ship'].map((cmd) => run([cmd, '--bogus'])),
    );
    expect(codes).toEqual([2, 2, 2, 2]);
    expect(await run(['ship', '1.1.0', '--dryrun'])).toBe(2);
    expect(await run(['nope'])).toBe(2);
  });

  it('stops every command on a registry of a later format version', async () => {
    const err: string[] = [];
    quiet();
    vi.mocked(console.error).mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
    // check reports it as a problem on stdout (ADR 0011, amended: Q140).
    vi.mocked(console.log).mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
    const root = demo();
    const cfg = join(root, '.archeion/archeion.json');
    writeFileSync(
      cfg,
      readFileSync(cfg, 'utf8').replace('"formatVersion": 1', '"formatVersion": 2'),
    );
    process.chdir(root);
    const codes = await Promise.all(
      [['build'], ['check'], ['triage'], ['ship', '9.9.9', '--dry']].map((a) => run(a)),
    );
    expect(codes.every((c) => c !== 0)).toBe(true);
    expect(
      err.filter((e) => e.includes('uses format version 2, newer than this Archeion reads (1)')),
    ).toHaveLength(4);
  });

  it('reads a format-0 registry with the notice in every command, and check still passes', async () => {
    const warned: string[] = [];
    let stdout = '';
    quiet();
    vi.spyOn(console, 'warn').mockImplementation(
      (...a: unknown[]) => void warned.push(a.join(' ')),
    );
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      stdout += String(s);
      return true;
    });
    const root = demo();
    const cfg = join(root, '.archeion/archeion.json');
    writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('"formatVersion": 1,', ''));
    process.chdir(root);
    expect(await run(['check', '--json'])).toBe(0);
    expect(JSON.parse(stdout)).toHaveProperty('problems', []);
    expect(stdout).toContain('"message": "format 0: run archeion migrate');
    stdout = '';
    expect(await run(['triage', '--json'])).toBe(0);
    expect(JSON.parse(stdout)).toHaveProperty('version', 1);
    expect(stdout).toContain('"notes": [\n    "format 0: run archeion migrate');
    expect(warned).toEqual([]);
    expect(await run(['ship', '9.9.9', '--dry'])).toBe(0);
    expect(warned.some((w) => w.startsWith('note: format 0: run archeion migrate'))).toBe(true);
  });

  it('ends each check problem with its id, and --json prints only the JSON', async () => {
    const lines: string[] = [];
    let stdout = '';
    quiet();
    vi.stubEnv('GITHUB_ACTIONS', 'false');
    vi.mocked(console.log).mockImplementation((...a: unknown[]) => void lines.push(a.join(' ')));
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      stdout += String(s);
      return true;
    });
    const root = demo();
    const readme = join(root, '.archeion/rules/README.md');
    writeFileSync(readme, `${readFileSync(readme, 'utf8')}\nstale\n`);
    process.chdir(root);
    expect(await run(['check'])).toBe(1);
    expect(lines).toContain(
      'error   .archeion/rules/README.md: out of date: run archeion build [readme.out-of-date]',
    );
    lines.length = 0;
    expect(await run(['check', '--json'])).toBe(1);
    expect(lines).toEqual([]);
    const out: unknown = JSON.parse(stdout);
    expect(out).toMatchObject({
      version: 1,
      problems: [
        {
          id: 'readme.out-of-date',
          file: '.archeion/rules/README.md',
          message: 'out of date: run archeion build',
        },
      ],
    });
    expect(out).toHaveProperty('notices');
  });

  it('reports an archeion.json that fails to open as one check problem with an id', async () => {
    let stdout = '';
    quiet();
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      stdout += String(s);
      return true;
    });
    const root = demo();
    writeFileSync(join(root, '.archeion/archeion.json'), '{ "bogus": 1 }');
    process.chdir(root);
    expect(await run(['check', '--json'])).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      version: 1,
      problems: [
        {
          id: 'config.invalid',
          file: 'archeion.json',
          message: 'archeion.json: unknown field "bogus"',
        },
      ],
      notices: [],
    });
    stdout = '';
    rmSync(join(root, '.archeion/archeion.json'));
    expect(await run(['check', '--json'])).toBe(1);
    expect(JSON.parse(stdout)).toMatchObject({ problems: [{ id: 'config.missing' }] });
  });

  it("prints the package's version with --version or -v", async () => {
    const out: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => {
      out.push(String(s));
      return true;
    });
    const { version } = packageInfo();
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
    expect(await run(['--version'])).toBe(0);
    expect(await run(['-v'])).toBe(0);
    expect(out).toEqual([`${version}\n`, `${version}\n`]);
  });

  it('builds the README and the site, then passes check', async () => {
    quiet();
    const root = demo();
    process.chdir(root);
    expect(await run(['build'])).toBe(0);
    expect(existsSync(join(root, '.archeion/web/index.html'))).toBe(true);
    const data: unknown = JSON.parse(readFileSync(join(root, '.archeion/web/rules.json'), 'utf8'));
    expect(data).toMatchObject({ config: { title: 'Demo Archeion', project: 'Demo' } });
    expect(await run(['check'])).toBe(0);
  });

  it("writes the Archeion folder's own .gitignore once, and never the repo's", async () => {
    quiet();
    const root = demo();
    process.chdir(root);
    const ignore = join(root, '.archeion/.gitignore');
    rmSync(ignore, { force: true });
    expect(await run(['build'])).toBe(0);
    expect(readFileSync(ignore, 'utf8')).toBe('web/\n');
    expect(existsSync(join(root, '.gitignore'))).toBe(false);
    const ignored = execFileSync('git', ['check-ignore', '.archeion/web/index.html'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(ignored.trim()).toBe('.archeion/web/index.html');
    writeFileSync(ignore, '# ours\n');
    expect(await run(['build'])).toBe(0);
    expect(readFileSync(ignore, 'utf8')).toBe('# ours\n');
    rmSync(ignore);
    expect(await run(['build', '--out', 'public/decisions'])).toBe(0);
    expect(existsSync(ignore)).toBe(false);
  });

  it('reads a checkout with CRLF line endings the same as one with LF', async () => {
    quiet();
    const lf = demo();
    process.chdir(lf);
    expect(await run(['build'])).toBe(0);
    const crlf = demo();
    toCrlf(crlf);
    process.chdir(crlf);
    expect(await run(['build'])).toBe(0);
    const site = '.archeion/web/rules.json';
    expect(readFileSync(join(crlf, site), 'utf8')).toBe(readFileSync(join(lf, site), 'utf8'));
    toCrlf(join(crlf, '.archeion'));
    expect(await run(['check'])).toBe(0);
  });

  it('writes the site where --out says, with --base in its data', async () => {
    quiet();
    const root = demo();
    process.chdir(root);
    expect(await run(['build', '--out', 'public/decisions', '--base', '/decisions/'])).toBe(0);
    const data: unknown = JSON.parse(
      readFileSync(join(root, 'public/decisions/rules.json'), 'utf8'),
    );
    expect(data).toMatchObject({ base: '/decisions/' });
  });

  it('ship --dry reports and writes nothing; ship writes and keeps keywords', async () => {
    quiet();
    const root = demo();
    process.chdir(root);
    const file = join(root, '.archeion/rules/storage.json');
    const before = readFileSync(file, 'utf8');
    expect(await run(['ship', '1.1.0', '--dry', '--date', '2026-03-01'])).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(await run(['ship', '1.1.0', '--date', '2026-03-01'])).toBe(0);
    const rules: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(rules)) throw new Error('not an array');
    const r: unknown = rules.find(
      (x) => typeof x === 'object' && x !== null && Reflect.get(x, 'id') === 'store.flush-batch',
    );
    expect(r).toMatchObject({ status: 'active', since: '1.1.0', keywords: ['durability'] });
    expect(await run(['check'])).toBe(0);
  });

  it('ship warns when it falls back to today, and not with --date', async () => {
    quiet();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.chdir(demo());
    expect(await run(['ship', '1.1.0', '--dry', '--date', '2026-03-01'])).toBe(0);
    expect(warn).not.toHaveBeenCalled();
    expect(await run(['ship', '1.1.0', '--dry'])).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("there's no v1.1.0 tag and no --date"),
    );
  });

  it('ship cites the tag the repo uses, with or without a v', async () => {
    quiet();
    const root = demo();
    process.chdir(root);
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
    const shippedRef = (): string | undefined => {
      const data: unknown = JSON.parse(
        readFileSync(join(root, '.archeion/rules/storage.json'), 'utf8'),
      );
      return rulesIn(data)
        .find((r) => r.id === 'store.flush-batch')
        ?.events.at(-1)?.ref;
    };
    // No tags at all: `v`, as before.
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(await run(['ship', '1.1.0', '--dry', '--date', '2026-03-01'])).toBe(0);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('citing v1.1.0'));
    // Bare tags only: the release's tag is bare too, before and after it exists.
    git('tag', '1.0.0');
    expect(await run(['ship', '1.1.0', '--dry', '--date', '2026-03-01'])).toBe(0);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('citing 1.1.0'));
    git('tag', '1.1.0');
    expect(await run(['ship', '1.1.0'])).toBe(0);
    expect(shippedRef()).toBe('1.1.0');
    expect(await run(['check'])).toBe(0);
  });

  it('ship prefers the v tag when both forms exist', async () => {
    quiet();
    const root = demo();
    process.chdir(root);
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
    git('tag', '1.0.0');
    git('tag', 'v1.1.0');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(await run(['ship', '1.1.0', '--dry'])).toBe(0);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('citing v1.1.0'));
  });

  it('rejects a bad version or date', async () => {
    quiet();
    process.chdir(demo());
    expect(await run(['ship', 'one'])).toBe(2);
    expect(await run(['ship', '1.1.0', '--date', 'March'])).toBe(2);
  });
});

describe('serve', () => {
  it('moves to the next port when the first is taken', async () => {
    const holder = createServer();
    await new Promise<void>((r) => holder.listen(0, '127.0.0.1', () => r()));
    const addr = holder.address();
    if (addr === null || typeof addr === 'string') throw new Error('no port');
    const first = addr.port;
    const next = createServer();
    const got = await listenFrom(next, first, 5, '127.0.0.1');
    expect(got).toBeGreaterThan(first);
    await new Promise<void>((r) => next.close(() => r()));
    await new Promise<void>((r) => holder.close(() => r()));
  });

  it("reloads open tabs when the page's own sources change", async () => {
    quiet();
    const ws = openWorkspace(demo());
    const board = mkdtempSync(join(tmpdir(), 'archeion-board-'));
    cpSync(BOARD_DIR, board, { recursive: true });
    const served = await serve(ws, { port: 32724, board });
    try {
      const events = await fetch(`${served.url}__archeion/events`);
      const reader = events.body!.getReader();
      await reader.read(); // ': connected'
      const css = join(board, 'shell.css');
      writeFileSync(css, `${readFileSync(css, 'utf8')}\n.edited-in-test {}\n`);
      const { value } = await reader.read();
      expect(new TextDecoder().decode(value)).toMatch(/^data: /);
      expect(await (await fetch(served.url)).text()).toContain('edited-in-test');
      await reader.cancel();
    } finally {
      await served.close();
    }
  });

  it('says so and still reloads when the system cannot watch (ENOSPC)', async () => {
    quiet();
    const ws = openWorkspace(demo());
    const board = mkdtempSync(join(tmpdir(), 'archeion-board-'));
    cpSync(BOARD_DIR, board, { recursive: true });
    const warn = vi.fn();
    const served = await serve(ws, {
      port: 32780,
      board,
      watch: {
        watchFn: () => {
          throw Object.assign(new Error('ENOSPC: System limit for number of file watchers'), {
            code: 'ENOSPC',
          });
        },
        warn,
        pollMs: 20,
      },
    });
    try {
      expect(warn).toHaveBeenCalled();
      expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).toContain('max_user_watches');
      const events = await fetch(`${served.url}__archeion/events`);
      const reader = events.body!.getReader();
      await reader.read(); // ': connected'
      const css = join(board, 'shell.css');
      writeFileSync(css, `${readFileSync(css, 'utf8')}\n.polled-in-test {}\n`);
      const { value } = await reader.read();
      expect(new TextDecoder().decode(value)).toMatch(/^data: /);
      expect(await (await fetch(served.url)).text()).toContain('polled-in-test');
      await reader.cancel();
    } finally {
      await served.close();
    }
  });
});
