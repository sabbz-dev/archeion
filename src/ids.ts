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

export type IdClass = 'format' | 'change' | 'generated' | 'environment';

export const CHECK_IDS = {
  'config.missing': { class: 'format', what: 'no archeion.json where the command looked' },
  'config.invalid': { class: 'format', what: 'archeion.json is not valid JSON or has a bad field' },
  'format.unsupported': {
    class: 'format',
    what: 'formatVersion is not a whole number, or is newer than this Archeion reads',
  },
  'concept.shape': { class: 'format', what: 'concepts.json or a concept has the wrong shape' },
  'concept.duplicate': { class: 'format', what: 'a concept id or prefix is used twice' },
  'concept.no-file': { class: 'format', what: 'a concept has no rules file' },
  'keyword.shape': { class: 'format', what: 'keywords.json or a keyword has the wrong shape' },
  'keyword.duplicate': { class: 'format', what: 'a keyword id is used twice' },
  'rule.file-shape': {
    class: 'format',
    what: 'a rules file is not valid JSON, not an array, or names no concept',
  },
  'rule.shape': {
    class: 'format',
    what: 'a rule has an unknown field or a field of the wrong type',
  },
  'rule.id': { class: 'format', what: "a rule id or alias doesn't fit its concept's prefix" },
  'rule.duplicate-id': { class: 'format', what: 'an id or alias is used twice' },
  'rule.unknown-link': {
    class: 'format',
    what: "related or supersededBy names a rule that doesn't exist",
  },
  'rule.unknown-keyword': { class: 'format', what: "a keyword isn't in keywords.json" },
  'rule.status-fields': {
    class: 'format',
    what: "the rule's status and its since, target, supersededBy or events disagree",
  },
  'rule.repo-rule': { class: 'format', what: 'a repo rule has versions or a shipped event' },
  'rule.closed-status': {
    class: 'format',
    what: 'its last status-setting event closes the rule, but its status is open',
  },
  'rule.code-path': { class: 'environment', what: "a code path doesn't exist" },
  'rule.target-reached': {
    class: 'environment',
    what: 'a decided or proposed rule targets a version the packages already reached',
  },
  'event.shape': {
    class: 'format',
    what: 'an event has an unknown field or a field of the wrong type',
  },
  'event.order': { class: 'format', what: 'events are not oldest first' },
  'event.ref-form': {
    class: 'format',
    what: "an event's ref doesn't parse, or isn't a kind its type takes",
  },
  'event.repeated-close': {
    class: 'format',
    what: 'the same closing event follows itself with no reopened between',
  },
  'event.rewritten': {
    class: 'change',
    what: 'a past event from the base is no longer on the rule (events are append-only)',
  },
  'ref.adr-missing': { class: 'format', what: 'a ref names an ADR or heading that does not exist' },
  'ref.ambiguous': { class: 'format', what: 'a bare ADR number that several files share' },
  'ref.adr-renamed': { class: 'format', what: 'a ref names an ADR file git saw renamed' },
  'ref.adr-deleted': {
    class: 'format',
    what: 'a ref to a deleted ADR on a rule with no closing event after it',
  },
  'ref.shallow-history': {
    class: 'environment',
    what: "a ref names no ADR, and a shallow clone can't look up deleted ones",
  },
  'ref.source': {
    class: 'format',
    what: 'a source ref names an unknown kind, document or heading',
  },
  'unit.rules-line-missing': { class: 'format', what: 'a counted unit has no Rules: line' },
  'unit.unknown-rule': { class: 'format', what: "a Rules: line names a rule that doesn't exist" },
  'unit.mismatch': {
    class: 'format',
    what: "a unit's Rules: line and the events citing it disagree",
  },
  'source.missing-folder': { class: 'environment', what: "a source folder doesn't exist" },
  'source.duplicate-name': { class: 'format', what: 'two source files have one name' },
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
  'theme.unreadable': { class: 'format', what: 'theme.json is missing or not valid JSON' },
  'theme.field': { class: 'format', what: 'a theme section or value is wrong' },
  'theme.unknown-token': { class: 'format', what: "a tokens key isn't a token the page defines" },
  'readme.out-of-date': { class: 'generated', what: "rules/README.md isn't what build writes" },
} as const satisfies Record<string, { class: IdClass; what: string }>;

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
