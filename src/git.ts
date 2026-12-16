// The few git commands Archeion runs, behind one small interface so the rest
// of the code never builds a command line itself. Reads only.
import { execFileSync } from 'node:child_process';

export interface Git {
  /** git's output for `args`, or `undefined` when git fails or isn't installed. */
  run(args: string[]): string | undefined;
}

/**
 * A Git that runs the real `git` in `cwd`. Paths come out as written, not
 * octal-quoted, so a non-ASCII file name reads as the file it is; a name with
 * a double quote, a backslash or a control character is still quoted.
 */
export function gitIn(cwd: string): Git {
  return {
    run(args) {
      try {
        return execFileSync('git', ['-c', 'core.quotepath=off', ...args], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          maxBuffer: 1 << 28,
        });
      } catch {
        return undefined;
      }
    },
  };
}

/** The commit id `rev` names, or `undefined` when there's no such commit here. */
export function commitOf(git: Git, rev: string): string | undefined {
  return git.run(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`])?.trim() || undefined;
}

/** A file's text at `rev`, or `undefined` when it doesn't exist there. */
export function showAt(git: Git, rev: string, path: string): string | undefined {
  return git.run(['show', `${rev}:${path}`]);
}

/** The names of the files directly in `dir` at `rev`, as paths; none when the folder isn't there. */
export function filesAt(git: Git, rev: string, dir: string): string[] {
  const out = git.run(['ls-tree', '--name-only', `${rev}:${dir}`]);
  if (out === undefined) return [];
  return out
    .split('\n')
    .filter(Boolean)
    .map((n) => `${dir}/${n}`);
}

/** The paths that differ between two commits (added, changed or deleted), without rename pairing. */
export function changedBetween(git: Git, base: string, head: string): string[] | undefined {
  const out = git.run(['diff', '--name-only', '--no-renames', base, head]);
  return out?.split('\n').filter(Boolean);
}

/** Whether the clone's history is shallow, so older commits may be missing. */
export function isShallow(git: Git): boolean {
  return git.run(['rev-parse', '--is-shallow-repository'])?.trim() === 'true';
}

/**
 * The files under `dir` deleted on the history of `rev` (HEAD when left out),
 * newest deletion first, each with the commit that deleted it; for HEAD, first
 * those deleted since HEAD, with none. A rename shows as a deletion here; see renamedIn.
 */
export function deletedUnder(
  git: Git,
  dir: string,
  rev?: string,
): { path: string; commit?: string }[] {
  const out = git.run([
    'log',
    '--no-renames',
    '--diff-filter=D',
    '--name-only',
    '--format=%x01%H',
    rev ?? 'HEAD',
    '--',
    dir,
  ]);
  if (out === undefined) return [];
  const list: { path: string; commit?: string }[] = [];
  // Deleted in the working tree or the index, not yet committed: `build` runs before the commit.
  const now =
    rev === undefined
      ? git.run(['diff', '--no-renames', '--diff-filter=D', '--name-only', 'HEAD', '--', dir])
      : undefined;
  for (const path of now?.split('\n').filter(Boolean) ?? []) list.push({ path });
  for (const chunk of out.split('\x01').slice(1)) {
    const [commit = '', ...paths] = chunk.split('\n').filter(Boolean);
    for (const path of paths) list.push({ path, commit });
  }
  return list;
}

/**
 * The files under `dir` that `commit` renamed (with none, the changes since
 * HEAD), by old path, from git's rename detection. Every rename git reports: the
 * caller decides which ends count (goneAdrs keeps only a rename to an ADR file).
 */
export function renamedIn(git: Git, commit: string | undefined, dir: string): Map<string, string> {
  const revs = commit === undefined ? ['HEAD'] : [`${commit}^`, commit];
  const out = git.run(['diff', '-M', '--name-status', ...revs, '--', dir]);
  const moved = new Map<string, string>();
  for (const line of out?.split('\n') ?? []) {
    const [status, from, to] = line.split('\t');
    if (status?.startsWith('R') && from && to) moved.set(from, to);
  }
  return moved;
}
