// The few git commands Archeion runs, behind one small interface so the rest
// of the code never builds a command line itself. Reads only.
import { execFileSync } from 'node:child_process';

export interface Git {
  /** git's output for `args`, or `undefined` when git fails or isn't installed. */
  run(args: string[]): string | undefined;
}

/** A Git that runs the real `git` in `cwd`. */
export function gitIn(cwd: string): Git {
  return {
    run(args) {
      try {
        return execFileSync('git', args, {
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
