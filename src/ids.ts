// The id of every problem `archeion check` reports (ADR 0011, amended: Q140 to Q142, Q135).
// An id is `<area>.<what>`. One id may cover several messages that share one fix; a
// message may change its wording, an id doesn't. Ids are part of the CLI surface,
// so renaming one follows the deprecation rule.
//
// Each id has a class:
// - `format`: fails stored data, so a new one rejects a registry the last release accepted;
// - `change`: judges a diff against a base (pairing, append-only, removed ids);
// - `generated`: a file `build` writes is out of date, fixed by running it;
// - `environment`: the host's repo changed, not the registry (a target reached, a code
//   path gone, a shallow clone).
//
// A format id also records `since`, the format version it arrived in (ADR 0011, amended:
// Q145). Every check 0.1 to 0.3 ran is format 0. On a registry in an older format, a
// problem from a newer-format check is a notice until `archeion migrate` moves it on.

export type IdClass = 'format' | 'change' | 'generated' | 'environment';

export interface IdInfo {
  class: IdClass;
  /** For a format id: the format version the check arrived in. */
  since?: number;
  what: string;
}

export const CHECK_IDS = {
  'config.missing': {
    class: 'format',
    since: 0,
    what: 'no archeion.json where the command looked',
  },
  'config.invalid': {
    class: 'format',
    since: 0,
    what: 'archeion.json is not valid JSON or has a bad field',
  },
  'format.unsupported': {
    class: 'format',
    since: 0,
    what: 'formatVersion is not a whole number, or is newer than this Archeion reads',
  },
  'concept.shape': {
    class: 'format',
    since: 0,
    what: 'concepts.json or a concept has the wrong shape',
  },
  'concept.duplicate': { class: 'format', since: 0, what: 'a concept id or prefix is used twice' },
  'concept.no-file': { class: 'format', since: 0, what: 'a concept has no rules file' },
  'keyword.shape': {
    class: 'format',
    since: 0,
    what: 'keywords.json or a keyword has the wrong shape',
  },
  'keyword.duplicate': { class: 'format', since: 0, what: 'a keyword id is used twice' },
  'rule.file-shape': {
    class: 'format',
    since: 0,
    what: 'a rules file is not valid JSON, not an array, or names no concept',
  },
  'rule.shape': {
    class: 'format',
    since: 0,
    what: 'a rule has an unknown field or a field of the wrong type',
  },
  'rule.id': {
    class: 'format',
    since: 0,
    what: "a rule id or alias doesn't fit its concept's prefix",
  },
  'rule.duplicate-id': { class: 'format', since: 0, what: 'an id or alias is used twice' },
  'rule.unknown-link': {
    class: 'format',
    since: 0,
    what: "related or supersededBy names a rule that doesn't exist",
  },
  'rule.unknown-keyword': { class: 'format', since: 0, what: "a keyword isn't in keywords.json" },
  'rule.status-fields': {
    class: 'format',
    since: 0,
    what: "the rule's status and its since, target, supersededBy or events disagree",
  },
  'rule.repo-rule': {
    class: 'format',
    since: 0,
    what: 'a repo rule has versions or a shipped event',
  },
  'rule.closed-status': {
    class: 'format',
    since: 0,
    what: 'its last status-setting event closes the rule, but its status is open',
  },
  'rule.code-path': { class: 'environment', what: "a code path doesn't exist" },
  'rule.target-reached': {
    class: 'environment',
    what: 'a decided or proposed rule targets a version the packages already reached',
  },
  'event.shape': {
    class: 'format',
    since: 0,
    what: 'an event has an unknown field or a field of the wrong type',
  },
  'event.order': { class: 'format', since: 0, what: 'events are not oldest first' },
  'event.ref-form': {
    class: 'format',
    since: 0,
    what: "an event's ref doesn't parse, or isn't a kind its type takes",
  },
  'event.repeated-close': {
    class: 'format',
    since: 0,
    what: 'the same closing event follows itself with no reopened between',
  },
  'event.rewritten': {
    class: 'change',
    what: 'a past event from the base is no longer on the rule (events are append-only)',
  },
  'ref.adr-missing': {
    class: 'format',
    since: 0,
    what: 'a ref names an ADR or heading that does not exist',
  },
  'ref.ambiguous': {
    class: 'format',
    since: 0,
    what: 'a bare ADR number that several files share',
  },
  'ref.adr-renamed': { class: 'format', since: 0, what: 'a ref names an ADR file git saw renamed' },
  'ref.adr-deleted': {
    class: 'format',
    since: 0,
    what: 'a ref to a deleted ADR on a rule with no closing event after it',
  },
  'ref.adr-number-reused': {
    class: 'change',
    what: 'an unchanged bare-number ref whose ADR left the number, and another file has it now',
  },
  'ref.shallow-history': {
    class: 'environment',
    what: "a ref names no ADR, and a shallow clone can't look up deleted ones",
  },
  'ref.source': {
    class: 'format',
    since: 0,
    what: 'a source ref names an unknown kind, document or heading',
  },
  'unit.rules-line-missing': {
    class: 'format',
    since: 0,
    what: 'a counted unit has no Rules: line',
  },
  'unit.unknown-rule': {
    class: 'format',
    since: 0,
    what: "a Rules: line names a rule that doesn't exist",
  },
  'unit.mismatch': {
    class: 'format',
    since: 0,
    what: "a unit's Rules: line and the events citing it disagree",
  },
  'source.missing-folder': { class: 'environment', what: "a source folder doesn't exist" },
  'source.duplicate-name': { class: 'format', since: 0, what: 'two source files have one name' },
  'state.base-missing': {
    class: 'environment',
    what: "the base commit isn't in this clone (shallow, or no merge base)",
  },
  'pairing.unpaired': { class: 'change', what: 'an ADR unit changed and none of its rules did' },
  'pairing.status-ended': {
    class: 'change',
    what: "an ADR's status ended and no rule citing it changed",
  },
  'pairing.ids-removed': {
    class: 'change',
    what: 'rule ids or aliases disappeared since the base',
  },
  'theme.unreadable': {
    class: 'format',
    since: 0,
    what: 'theme.json is missing or not valid JSON',
  },
  'theme.field': { class: 'format', since: 0, what: 'a theme section or value is wrong' },
  'theme.unknown-token': {
    class: 'format',
    since: 0,
    what: "a tokens key isn't a token the page defines: a notice, never a problem, from format 1",
  },
  'readme.out-of-date': { class: 'generated', what: "rules/README.md isn't what build writes" },
} as const satisfies Record<string, IdInfo>;

export type CheckId = keyof typeof CHECK_IDS;

/** Every id, in the order above. */
export const checkIds = (): CheckId[] => Object.keys(CHECK_IDS).filter(isCheckId);

/** Whether `s` is a check id. */
export const isCheckId = (s: string): s is CheckId => Object.hasOwn(CHECK_IDS, s);

/** The areas an id may start with (ADR 0011, amended: Q141). */
export const ID_AREAS = [
  'config',
  'format',
  'concept',
  'keyword',
  'rule',
  'event',
  'ref',
  'unit',
  'source',
  'state',
  'pairing',
  'theme',
  'readme',
] as const;

/**
 * Whether a problem with id `id` waits as a notice on a registry in format `version`:
 * a format check that arrived in a later format (ADR 0011, amended: Q145).
 */
export function waitsForFormat(
  id: string,
  version: number,
  table: Readonly<Record<string, IdInfo>> = CHECK_IDS,
): boolean {
  const info = table[id];
  return info?.class === 'format' && info.since !== undefined && info.since > version;
}
