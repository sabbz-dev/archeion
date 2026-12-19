// The two-way link between ADR units and rules (ADR 0009, decision 4): a
// heading unit's `Rules:` line names exactly the rules whose events cite it.
// `archeion check` fails on a mismatch; `archeion triage` lists them.
import { adrStem, type Unit } from './adr.ts';
import { eventAt } from './pairing.ts';
import { parseRef } from './registry.ts';

export interface RuleLinks {
  /** Each id and alias, to the rule's own id. */
  idOf: Map<string, string>;
  /**
   * `<ADR number as a number>#<anchor>`, or `<file name>#<anchor>` for a ref that
   * names the file (amended 2026-12-04), to the ids of the rules with an event citing it.
   */
  citing: Map<string, Set<string>>;
}

const isStr = (v: unknown): v is string => typeof v === 'string';

/**
 * The links from a list of rules as parsed JSON, which may be malformed. `keysAt`
 * gives some events' keys in place of their own, by `eventAt(rule, index)`: `triage`
 * passes the file each unchanged bare ref meant at the base (ADR 0003, amended
 * 2026-12-16); `check` passes none, so its unit checks read the working tree.
 */
export function ruleLinks(
  rules: Iterable<object>,
  keysAt: ReadonlyMap<string, string[]> = new Map(),
): RuleLinks {
  const idOf = new Map<string, string>();
  const citing = new Map<string, Set<string>>();
  for (const r of rules) {
    const id: unknown = Reflect.get(r, 'id');
    if (!isStr(id)) continue;
    const aliases: unknown = Reflect.get(r, 'aliases');
    idOf.set(id, id);
    if (Array.isArray(aliases)) for (const a of aliases as unknown[]) if (isStr(a)) idOf.set(a, id);
    const events: unknown = Reflect.get(r, 'events');
    if (!Array.isArray(events)) continue;
    (events as unknown[]).forEach((e, i) => {
      for (const key of eventKeys(id, i, e, keysAt))
        citing.set(key, (citing.get(key) ?? new Set()).add(id));
    });
  }
  return { idOf, citing };
}

/** The link keys of a rule's event, as `ruleLinks` reads them: none when its ref names no ADR. */
export function eventKeys(
  id: string,
  index: number,
  event: unknown,
  keysAt: ReadonlyMap<string, string[]> = new Map(),
): string[] {
  const raw: unknown =
    typeof event === 'object' && event !== null ? Reflect.get(event, 'ref') : undefined;
  const ref = isStr(raw) ? parseRef(raw) : undefined;
  if (ref?.kind !== 'adr') return [];
  return (
    keysAt.get(eventAt(id, index)) ?? [
      ref.file === undefined ? citeKey(ref.number, ref.anchor) : `${ref.file}#${ref.anchor}`,
    ]
  );
}

export const citeKey = (adrNumber: string, anchor: string): string =>
  `${Number(adrNumber)}#${anchor}`;

/** An ADR as the links see it: its number, and its path relative to the ADR folder. */
export interface LinkedAdr {
  number: string;
  file: string;
}

/** The rules whose events cite a unit, by its ADR's number or by its file's name, by their own ids. */
export function citedBy(links: RuleLinks, adr: LinkedAdr, u: Unit): string[] {
  if (u.anchor === null) return [];
  return [
    ...new Set([
      ...(links.citing.get(citeKey(adr.number, u.anchor)) ?? []),
      ...(links.citing.get(`${adrStem(adr.file)}#${u.anchor}`) ?? []),
    ]),
  ];
}

export interface Mismatch {
  /** `named`: on the `Rules:` line, no event cites the unit; `cited`: an event cites it, not on the line. */
  kind: 'named' | 'cited';
  id: string;
  message: string;
}

/** A heading unit's mismatches between its `Rules:` line and the events citing it. */
export function unitMismatches(links: RuleLinks, adr: LinkedAdr, u: Unit): Mismatch[] {
  if (u.anchor === null) return [];
  const out: Mismatch[] = [];
  const cites = new Set(citedBy(links, adr, u));
  const named = new Set(u.rules.map((id) => links.idOf.get(id) ?? id));
  for (const id of u.rules) {
    const rule = links.idOf.get(id);
    if (rule !== undefined && !u.bearsOn.includes(id) && !cites.has(rule))
      out.push({
        kind: 'named',
        id,
        message: `${u.name}: its Rules: line names "${id}", but no event of it cites #${u.anchor}`,
      });
  }
  for (const id of cites)
    if (!named.has(id))
      out.push({
        kind: 'cited',
        id,
        message: `${u.name}: "${id}" has an event citing #${u.anchor}, but isn't on its Rules: line`,
      });
  return out;
}
