// Bare ADR numbers read at the base (ADR 0003, amended 2026-12-16). A ref such as
// `adr/0009#decision` on an event the base already had, with the same ref string,
// means the file that had number 9 at the base, or, when no file had it then, the
// deleted file the ref reached through history then. When that file has since left
// its path and another file has the number now, `check` fails with
// `ref.adr-number-reused`, and `triage` lists the ref with the file it meant. A ref
// added or edited since the base resolves in the working tree, as before.
import { adrFileNumber, adrStem, adrsNamed, sameAdr } from './adr.ts';
import { cfg } from './config.ts';
import { filesAt, type Git, showAt } from './git.ts';
import { goneAdrs, readAdrHistory } from './history.ts';
import { eventAt, isRuleFile, rulesIn, unchangedEvents } from './pairing.ts';
import {
  type Adr,
  type AdrHistory,
  adrDir,
  type GoneAdr,
  parseRef,
  type Registry,
  rulesDir,
} from './registry.ts';
import type { CheckId } from './ids.ts';

/** An unchanged bare-number ref whose file at the base has left its path since. */
export interface Moved {
  /** The rule's id, and the event's place, type and date on it. */
  rule: string;
  index: number;
  type: string;
  date: string;
  /** The ref as written. */
  ref: string;
  number: string;
  anchor: string;
  /** The file the ref meant at the base, relative to the ADR folder. */
  meant: string;
  /** The last file the ADR had, when git saw it renamed and then deleted. */
  last?: string;
  /** The file git saw it renamed to, when that file is in the working tree. */
  movedTo?: string;
  /** The commit that took it from its path; none when the working tree did. */
  leftIn?: string;
  /** The files that have the number now, the file it was renamed to aside. */
  holders: string[];
}

export interface RefsAtBase {
  /** Deleted ADRs from HEAD's history, read as `readAdrHistory` reads them, or wider. */
  history: AdrHistory;
  /** The moved refs, by `eventAt(rule, index)`. */
  moved: Map<string, Moved>;
}

/**
 * A ref to change after a renumber (question 229, narrowed by question 231): the
 * rule, the event, the ref as written and the ref to write. For a file git read as
 * renamed, the new ref names that file; for one it read as deleted, it names the
 * deleted file (`adr/<file name>#anchor`), and `deleted` says so.
 */
export interface Repoint {
  rule: string;
  event: { index: number; type: string; date: string };
  ref: string;
  to: string;
  deleted: boolean;
}

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The rules in the registry's files, as parsed JSON. */
const rulesOfRegistry = (reg: Registry): Record<string, unknown>[] =>
  reg.files.flatMap((f) => (Array.isArray(f.data) ? f.data.filter(isRec) : []));

/** The ADR files at `rev`, relative to the ADR folder, as readAdrs finds them. */
function adrFilesAt(git: Git, rev: string): string[] {
  const dir = adrDir();
  const out = git.run(['ls-tree', '-r', '--name-only', rev, '--', dir]);
  return (out?.split('\n') ?? [])
    .filter((p) => p.startsWith(`${dir}/`))
    .map((p) => p.slice(dir.length + 1))
    .filter(
      (rel) =>
        rel.endsWith('.md') &&
        rel.split('/').length <= 2 &&
        adrFileNumber(rel, cfg().adr.files) !== undefined,
    );
}

const numberOf = (rel: string) => adrFileNumber(rel, cfg().adr.files) ?? '';

/**
 * The refs that resolve at `base`, and the history `check` reads deleted ADRs from.
 * With no base, none, and the history as `readAdrHistory` reads it. History is read
 * when its trigger holds, and also when an unchanged ref's file at the base is gone
 * from the working tree; the base's own history when no file had its number then.
 */
export function readRefsAtBase(
  git: Git,
  base: string | undefined,
  reg: Registry,
  adrs: Map<string, Adr>,
): RefsAtBase {
  const none = (need = false) => ({
    history: readAdrHistory(git, reg, adrs, need),
    moved: new Map<string, Moved>(),
  });
  if (base === undefined) return none();
  const headRules = rulesOfRegistry(reg);
  const baseRules = filesAt(git, base, rulesDir())
    .filter((p) => isRuleFile(p, rulesDir()))
    .flatMap((p) => rulesIn(showAt(git, base, p)));
  const unchanged = unchangedEvents(baseRules, headRules);
  if (unchanged.size === 0) return none();

  const atBase = adrFilesAt(git, base);
  type Pending = Omit<Moved, 'meant' | 'last' | 'holders' | 'movedTo' | 'leftIn'> & {
    meant?: string;
  };
  const pending: Pending[] = [];
  for (const r of headRules) {
    const id = r['id'];
    if (typeof id !== 'string' || !Array.isArray(r['events'])) continue;
    (r['events'] as unknown[]).forEach((e, index) => {
      if (!isRec(e) || !unchanged.has(eventAt(id, index))) return;
      const raw = e['ref'];
      const ref = typeof raw === 'string' ? parseRef(raw) : undefined;
      if (typeof raw !== 'string' || ref?.kind !== 'adr' || ref.file !== undefined) return;
      const had = atBase.filter((rel) => sameAdr(numberOf(rel), ref.number));
      // Shared at the base: the base can't say which, so the working tree decides.
      if (had.length > 1) return;
      if (had.length === 1 && adrs.has(had[0]!)) return;
      pending.push({
        rule: id,
        index,
        type: String(e['type']),
        date: String(e['date']),
        ref: raw,
        number: ref.number,
        anchor: ref.anchor,
        ...(had.length === 1 ? { meant: had[0]! } : {}),
      });
    });
  }
  if (pending.length === 0) return none();

  // Read whenever a ref resolves at the base: a renamed file is followed through it.
  const history = readAdrHistory(git, reg, adrs, true);
  const inBase = new Set(atBase);
  const baseGone: Map<string, GoneAdr> = pending.some((p) => p.meant === undefined)
    ? goneAdrs(git, (rel) => inBase.has(rel), base)
    : new Map<string, GoneAdr>();
  const moved = new Map<string, Moved>();
  for (const p of pending) {
    let gone: GoneAdr | undefined;
    if (p.meant !== undefined) gone = history.gone.get(p.meant);
    else {
      // No file had the number at the base: the deleted file the ref reached then.
      const then = adrsNamed(baseGone, { number: p.number });
      if (then.length !== 1 || adrs.has(then[0]!.file)) continue;
      gone = then[0];
    }
    const meant = p.meant ?? gone!.file;
    // A file git saw renamed, and the new file gone too: follow it to the last file the
    // ADR had, which a ref names without failing ref.adr-renamed.
    const seen = new Set([meant]);
    while (gone?.movedTo !== undefined && !adrs.has(gone.movedTo) && !seen.has(gone.movedTo)) {
      const next = history.gone.get(gone.movedTo);
      if (next === undefined) break;
      seen.add(next.file);
      gone = next;
    }
    const last = gone !== undefined && gone.file !== meant ? gone.file : undefined;
    const movedTo =
      gone?.movedTo !== undefined && adrs.has(gone.movedTo) ? gone.movedTo : undefined;
    const holders = [...adrs.values()]
      .filter((a) => sameAdr(a.number, p.number) && a.file !== movedTo)
      .map((a) => a.file);
    moved.set(eventAt(p.rule, p.index), {
      ...p,
      meant,
      ...(last === undefined ? {} : { last }),
      ...(movedTo === undefined ? {} : { movedTo }),
      ...(gone?.deletedIn === undefined ? {} : { leftIn: gone.deletedIn }),
      holders,
    });
  }
  return { history, moved };
}

/** `adr/<the file's name>#anchor`. */
const fileRef = (file: string, anchor: string) => `adr/${adrStem(file)}#${anchor}`;

/**
 * The ref to write for a moved ref, or `undefined` when it holds as it is: its file
 * kept the number under a new name (a retitle), or was deleted and left the number
 * empty, where `ref.adr-deleted` applies as before.
 */
export function repointOf(m: Moved, adrs: ReadonlyMap<string, Adr>): Repoint | undefined {
  const to = m.movedTo === undefined ? undefined : adrs.get(m.movedTo);
  if (to !== undefined && sameAdr(to.number, m.number)) return undefined;
  if (to === undefined && m.holders.length === 0) return undefined;
  return {
    rule: m.rule,
    event: { index: m.index, type: m.type, date: m.date },
    ref: m.ref,
    to: fileRef(to?.file ?? m.last ?? m.meant, m.anchor),
    deleted: to === undefined,
  };
}

/** Every ref to change after a renumber, in registry order: the source of the update's repoint items. */
export function repoints(at: RefsAtBase, adrs: ReadonlyMap<string, Adr>): Repoint[] {
  return [...at.moved.values()].flatMap((m) => repointOf(m, adrs) ?? []);
}

/**
 * `ref.adr-number-reused`: the file a ref meant at the base left the number and
 * another file has it now. `undefined` when the number is empty now, where
 * `ref.adr-renamed` and `ref.adr-deleted` apply as before, or when the ref holds.
 */
export function numberReused(
  m: Moved,
  adrs: ReadonlyMap<string, Adr>,
): { id: CheckId; message: string } | undefined {
  const fix = repointOf(m, adrs);
  if (fix === undefined || m.holders.length === 0) return undefined;
  const at = `ref "${m.ref}"`;
  const when = m.leftIn === undefined ? 'the working tree' : m.leftIn.slice(0, 7);
  const now = `ADR ${m.number} is now ${m.holders.join(' and ')}`;
  const old = fileRef(m.last ?? m.meant, m.anchor);
  const later = m.last === undefined ? '' : `was later ${m.last} and `;
  if (!fix.deleted)
    return {
      id: 'ref.adr-number-reused',
      message: `${at}: at the base it meant ${m.meant}, which ${later}was renamed to ${m.movedTo!} in ${when}, and ${now}: repoint the ref, as ${fix.to}; if the ADR was deleted instead, name the old file, as ${old}, and close the rule`,
    };
  const like = m.holders.filter((f) => adrs.get(f)?.anchors.has(m.anchor));
  return {
    id: 'ref.adr-number-reused',
    message: `${at}: at the base it meant ${m.meant}, which ${later}was deleted in ${when}, and ${now}: name the deleted file, as ${old}, and close the rule if its decision is gone; if the ADR moved, repoint the ref to its new file instead${like.length > 0 ? `, such as ${like.map((f) => fileRef(f, m.anchor)).join(' or ')}` : ''}`,
  };
}

/**
 * The link keys of each moved ref, by `eventAt` (see links.ts): the file it meant
 * at the base, the last file it had, and the file git saw it renamed to. For `triage`, so it lists such a
 * ref with the ADR it meant, not with the one that has its number now.
 */
export function movedKeys(at: RefsAtBase): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [k, m] of at.moved)
    out.set(
      k,
      [
        m.meant,
        ...(m.last === undefined ? [] : [m.last]),
        ...(m.movedTo === undefined ? [] : [m.movedTo]),
      ].map((f) => `${adrStem(f)}#${m.anchor}`),
    );
  return out;
}
