// Watching a folder for `archeion serve`. Node's recursive watch can fail, at
// start or later: on Linux when the system's limit on inotify watches is
// reached (ENOSPC), or when too many files are open (EMFILE). It used to fail
// silently, so the page stopped rebuilding with no sign. Now the failure is
// said on stderr, with what to do about it, and the folder is checked on a
// timer instead, so rebuilding keeps working.
import { existsSync, readdirSync, statSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';

/** How often a folder is checked once watching it has failed. */
export const POLL_MS = 1000;

export interface DirWatch {
  /** `watch` for the system's watcher, `poll` for the timer, `none` for a missing folder. */
  readonly mode: 'watch' | 'poll' | 'none';
  close: () => void;
}

export interface WatchOptions {
  /** Stands in for `fs.watch` (tests). */
  watchFn?: (dir: string, listener: (file: string | null) => void) => FSWatcher;
  /** Where the failure is said; stderr by default. */
  warn?: (message: string) => void;
  pollMs?: number;
  /** Paths (relative to the folder) whose changes don't count. */
  skip?: (rel: string) => boolean;
}

const systemWatch = (dir: string, listener: (file: string | null) => void): FSWatcher =>
  watch(dir, { recursive: true }, (_event, file) => listener(file));

/** A system error's code, such as `ENOSPC`. */
const codeOf = (err: unknown): string | undefined =>
  err instanceof Error && 'code' in err && typeof err.code === 'string' ? err.code : undefined;

/** What went wrong watching `dir`, and what to do about it. */
export function watchFailure(dir: string, err: unknown): string {
  const code = codeOf(err);
  const head = `archeion serve: can't watch ${dir} for changes`;
  const tail = `Checking it every ${POLL_MS / 1000} s instead, so the page still rebuilds.`;
  if (code === 'ENOSPC')
    return [
      `${head}: the system's limit on file watchers is reached (ENOSPC).`,
      tail,
      'To watch again, raise the limit and restart serve. On Linux:',
      '  sudo sysctl fs.inotify.max_user_watches=524288',
      "  (and add 'fs.inotify.max_user_watches=524288' to /etc/sysctl.conf to keep it)",
    ].join('\n');
  if (code === 'EMFILE')
    return [
      `${head}: too many files are open (EMFILE).`,
      tail,
      'To watch again, raise the open-file limit (for example `ulimit -n 4096`) and restart serve.',
    ].join('\n');
  const why = err instanceof Error ? err.message : String(err);
  return `${head}: ${why}\n${tail}`;
}

/** A fingerprint of every file under `dir`: path, size and modification time. */
function fingerprint(dir: string, skip: (rel: string) => boolean): string {
  if (!existsSync(dir)) return '';
  const parts: string[] = [];
  for (const rel of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (skip(rel)) continue;
    try {
      const s = statSync(join(dir, rel));
      if (s.isFile()) parts.push(`${rel}:${s.size}:${s.mtimeMs}`);
    } catch {
      // Gone between listing and reading: the next check sees it.
    }
  }
  return parts.toSorted().join('\n');
}

/**
 * Calls `onChange` when anything under `dir` changes: through the system's
 * watcher, or, when that fails, by checking the folder every `pollMs`.
 */
export function watchDir(
  dir: string,
  onChange: (file: string | null) => void,
  opts: WatchOptions = {},
): DirWatch {
  const watchFn = opts.watchFn ?? systemWatch;
  const warn = opts.warn ?? ((m: string) => console.error(m));
  const pollMs = opts.pollMs ?? POLL_MS;
  const skip = opts.skip ?? (() => false);
  let mode: DirWatch['mode'] = 'none';
  let watcher: FSWatcher | undefined;
  let timer: NodeJS.Timeout | undefined;

  const poll = () => {
    mode = 'poll';
    let last = fingerprint(dir, skip);
    timer = setInterval(() => {
      const now = fingerprint(dir, skip);
      if (now !== last) {
        last = now;
        onChange(null);
      }
    }, pollMs);
    timer.unref();
  };
  const fail = (err: unknown) => {
    watcher?.close();
    watcher = undefined;
    warn(watchFailure(dir, err));
    poll();
  };

  if (existsSync(dir)) {
    try {
      watcher = watchFn(dir, (file) => {
        if (!file || !skip(file)) onChange(file);
      });
      mode = 'watch';
      watcher.on('error', fail);
    } catch (err) {
      if (codeOf(err) === 'ENOENT') mode = 'none';
      else fail(err);
    }
  }

  return {
    get mode() {
      return mode;
    },
    close: () => {
      watcher?.close();
      clearInterval(timer);
    },
  };
}
