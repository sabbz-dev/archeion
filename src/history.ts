// Deleted ADRs, read from git history (ADR 0003, amended 2026-12-06). A ref to
// an ADR file that's gone from HEAD resolves at the last commit that had it, so
// past events keep their refs as written. Git is read only when some ref names
// no ADR at HEAD, so `build`, `serve` and `watch` don't run `git log` for nothing.
import { adrsNamed } from './adr.ts';
import { commitOf, deletedUnder, type Git, isShallow, renamedIn, showAt } from './git.ts';
import {
  type Adr,
  adrFileIn,
  type AdrHistory,
  adrDir,
  type GoneAdr,
  NO_HISTORY,
  parseAdr,
  parseRef,
  type Registry,
} from './registry.ts';

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Whether some event in the registry cites an ADR that no file at HEAD has. */
export function citesMissingAdr(reg: Registry, adrs: Map<string, Adr>): boolean {
  for (const f of reg.files) {
    const rules: unknown[] = Array.isArray(f.data) ? f.data : [];
    for (const r of rules) {
      const events: unknown[] = isRec(r) && Array.isArray(r['events']) ? r['events'] : [];
      for (const e of events) {
        const raw = isRec(e) ? e['ref'] : undefined;
        const ref = typeof raw === 'string' ? parseRef(raw) : undefined;
        if (ref?.kind === 'adr' && adrsNamed(adrs, ref).length === 0) return true;
      }
    }
  }
  return false;
}

/**
 * The ADR files deleted on HEAD's history and not back at HEAD, each read at
 * the last commit that had it; newest deletion wins. Nothing when no ref needs
 * it or this isn't a git repo. `need` reads it even when every ref names an ADR
 * at HEAD: `check` and `triage` pass it when a ref resolves at the base (ADR 0003,
 * amended 2026-12-16), and `build`, `migrate` and `ship` keep the trigger above.
 */
export function readAdrHistory(
  git: Git,
  reg: Registry,
  adrs: Map<string, Adr>,
  need = false,
): AdrHistory {
  if (!need && !citesMissingAdr(reg, adrs)) return NO_HISTORY;
  if (git.run(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true') return NO_HISTORY;
  return {
    state: isShallow(git) ? 'shallow' : 'full',
    gone: goneAdrs(git, (rel) => adrs.has(rel)),
  };
}

/**
 * The ADR files deleted on the history of `rev` (HEAD and the working tree when left
 * out) and not there at `rev` (`present`), each read at the last commit that had it,
 * with where git saw it renamed; newest deletion wins.
 */
export function goneAdrs(
  git: Git,
  present: (rel: string) => boolean,
  rev?: string,
): Map<string, GoneAdr> {
  const dir = adrDir();
  const gone = new Map<string, GoneAdr>();
  const renames = new Map<string, Map<string, string>>();
  for (const { path, commit } of deletedUnder(git, dir, rev)) {
    // As readAdrs: files in the folder, and `<n>-<name>/README.md` one down.
    const rel = adrFileIn(path, dir);
    if (rel === undefined || present(rel) || gone.has(rel)) continue;
    const pinned = commitOf(git, commit === undefined ? 'HEAD' : `${commit}^`);
    if (!pinned) continue;
    const text = showAt(git, pinned, path);
    const adr = text === undefined ? undefined : parseAdr(rel, text);
    if (!adr) continue;
    const key = commit ?? '';
    let moved = renames.get(key);
    if (!moved) {
      moved = renamedIn(git, commit, dir);
      renames.set(key, moved);
    }
    // A rename to a file that isn't an ADR file reads as a deletion (question 235).
    const raw = moved.get(path);
    const to = raw === undefined ? undefined : adrFileIn(raw, dir);
    gone.set(rel, {
      ...adr,
      pinned,
      ...(commit === undefined ? {} : { deletedIn: commit }),
      ...(to === undefined ? {} : { movedTo: to }),
    });
  }
  return gone;
}
