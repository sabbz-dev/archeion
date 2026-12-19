// The JSON Schemas for format 1 (ADR 0011, decision 4): one per format file, built from
// the constants the code validates with, so a schema can't drift from `archeion check`.
// They're editor hints only. The CLI never reads them; `check` stays the validator, and
// it checks more than a schema can say (refs that resolve, ids that match their concept,
// the history of each rule).
//
// `pnpm schemas` writes them to `schema/v1/`, which the npm package ships. A test fails
// when the committed files differ from what this module builds, and another checks that
// no schema rejects a registry `check` accepts.
import {
  CONCEPT_FIELDS,
  CONCEPT_PREFIX,
  DATE,
  EVENT_FIELDS,
  KEYWORD_FIELDS,
  KEYWORD_ID,
  RULE_FIELDS,
  RULE_ID,
} from './check.ts';
import { DEFAULTS, FORMAT_VERSION, SOURCE_KIND, THEME_NAMES } from './config.ts';
import { HINT_WORD_KEYS } from './hints.ts';
import {
  EVENT_TYPES,
  REF_FORMS,
  REF_KIND_FORMS,
  REF_KINDS,
  STATUSES,
  VERSION,
} from './registry.ts';
import {
  COLOUR_KEYS,
  DENSITIES,
  HEX,
  MODES,
  SAFE_VALUE,
  SIZE_RANGE,
  THEME_SECTIONS,
  TOKEN_NAME,
} from './theme.ts';

export type Schema = Record<string, unknown>;

/** Where the schemas are served once the site is up (ADR 0011, decision 4, amended 2026-12-19). */
export const SCHEMA_BASE = `https://sabbz.dev/archeion/schema/v${FORMAT_VERSION}/`;
/** The folder they're written to in this repo and in the package. */
export const SCHEMA_DIR = `schema/v${FORMAT_VERSION}`;

const DRAFT = 'https://json-schema.org/draft/2020-12/schema';
const HINTS_ONLY =
  'Editor hints only: archeion check does the validation, and checks more than this.';

/** A string that isn't empty or only spaces, as check's `isStr` reads it. */
const TEXT: Schema = { type: 'string', pattern: '\\S' };
const TEXTS: Schema = { type: 'array', items: TEXT };
const STRINGS: Schema = { type: 'array', items: { type: 'string' } };
const pattern = (re: RegExp, description?: string): Schema => {
  if (re.flags !== '') throw new Error(`a schema pattern takes no flags: ${String(re)}`);
  return description === undefined
    ? { type: 'string', pattern: re.source }
    : { type: 'string', pattern: re.source, description };
};
const anyPattern = (res: readonly RegExp[]): Schema =>
  res.length === 1 ? pattern(res[0]!) : { anyOf: res.map((re) => pattern(re)) };

/** A schema's `if`/`then` pair. */
const ifThen = (cond: Schema, then: Schema): Schema =>
  // oxlint-disable-next-line unicorn/no-thenable -- `then` is the JSON Schema keyword; the object is data, never awaited
  ({ if: cond, then });

/** A size in px, in the range theme.json allows. */
const px = (k: keyof typeof SIZE_RANGE): Schema => ({
  type: 'number',
  minimum: SIZE_RANGE[k][0],
  maximum: SIZE_RANGE[k][1],
  description: `px, from ${SIZE_RANGE[k][0]} to ${SIZE_RANGE[k][1]}.`,
});

function file(name: string, title: string, body: Schema): Schema {
  return { $schema: DRAFT, $id: `${SCHEMA_BASE}${name}`, title, description: HINTS_ONLY, ...body };
}

/** What each archeion.json key does, for the editor's hover; one line each. */
export const CONFIG_DESCRIPTIONS: Record<keyof typeof DEFAULTS, string> = {
  formatVersion: `The registry's format version. This format is ${FORMAT_VERSION}; ${FORMAT_VERSION - 1} is read with a notice to run archeion migrate.`,
  project: 'The project\'s name: the page and the rules README are called "<project> Archeion".',
  readmeIntro: "The rules README's first paragraph, in Markdown.",
  adrDir: 'Where the ADRs live, relative to the repo root.',
  rulesLinesFrom:
    'From this ADR number on, every decision and amendment has a Rules: line; empty holds no ADR to them by number.',
  sources:
    'Other folders of decision documents a ref can open, by kind: { "rfc": "docs/rfcs" } makes rfc/0001#anchor a ref.',
  github: 'Owner and repo on GitHub, for links from refs; empty leaves refs unlinked.',
  packagesDir:
    'Where published packages live, relative to the repo root, to read a shared version.',
  links: 'Derived links between rules: a key shared by more than cap rules in view is not drawn.',
  symbolsIgnore: "Backticked names that aren't symbols worth linking or searching by.",
  theme: 'The page\'s look; "custom" reads theme.json in the Archeion folder.',
  mark: "false hides the Archeion mark from the page's top bar.",
  adr: "File patterns, section names and hint words added to the ADR reader's defaults.",
};

/** One archeion.json key's schema, read off its default the way `parseConfig` reads it. */
function configKey(key: keyof typeof DEFAULTS): Schema {
  const description = CONFIG_DESCRIPTIONS[key];
  if (key === 'formatVersion')
    return { type: 'integer', minimum: FORMAT_VERSION - 1, maximum: FORMAT_VERSION, description };
  if (key === 'theme') return { enum: [...THEME_NAMES], description };
  if (key === 'mark') return { type: 'boolean', description };
  if (key === 'sources')
    return {
      type: 'object',
      propertyNames: { ...pattern(SOURCE_KIND), not: { const: 'adr' } },
      additionalProperties: { type: 'string', minLength: 1 },
      description,
    };
  if (key === 'adr') {
    const lists = Object.fromEntries(Object.keys(DEFAULTS.adr).map((k) => [k, STRINGS] as const));
    const hints = Object.fromEntries(HINT_WORD_KEYS.map((k) => [k, STRINGS] as const));
    return {
      type: 'object',
      properties: {
        ...lists,
        hints: { type: 'object', properties: hints, additionalProperties: false },
      },
      additionalProperties: false,
      description,
    };
  }
  const want: unknown = DEFAULTS[key];
  if (typeof want === 'string') return { type: 'string', description };
  if (Array.isArray(want)) return { ...STRINGS, description };
  if (typeof want === 'object' && want !== null)
    return {
      type: 'object',
      properties: Object.fromEntries(
        Object.entries(want).map(([k, v]) => [k, { type: typeof v }] as const),
      ),
      additionalProperties: false,
      description,
    };
  throw new Error(`archeion.json: no schema for "${key}"`);
}

function configSchema(): Schema {
  const keys = Object.keys(DEFAULTS).filter((k): k is keyof typeof DEFAULTS => k in DEFAULTS);
  return file('archeion.json', 'archeion.json', {
    type: 'object',
    properties: {
      $schema: { type: 'string' },
      ...Object.fromEntries(keys.map((k) => [k, configKey(k)] as const)),
    },
    additionalProperties: false,
  });
}

/** An event: its fields, the ref kinds its type takes, and the fields only some types have. */
function eventSchema(): Schema {
  const props: Record<string, Schema> = {
    type: { enum: [...EVENT_TYPES] },
    date: pattern(DATE, 'YYYY-MM-DD.'),
    ref: {
      anyOf: Object.values(REF_FORMS).map((re) => pattern(re)),
      description:
        'adr/NNNN#heading-anchor, adr/<file name>#heading-anchor, <source>/<name>#heading-anchor, #N, repo#N, owner/repo#N or vX.Y.Z.',
    },
    why: TEXT,
    prev: { ...TEXT, description: 'The wording or behaviour before this event.' },
    corrects: {
      type: 'string',
      pattern: `^(?:${EVENT_TYPES.join('|')}) ${DATE.source.slice(1, -1)}$`,
      description: 'On a corrected event: the type and date of the past event it replaces.',
    },
  };
  missing(props, EVENT_FIELDS, 'event');
  const byType = EVENT_TYPES.map((t) =>
    ifThen(
      { properties: { type: { const: t } }, required: ['type'] },
      { properties: { ref: anyPattern(REF_KINDS[t].flatMap((k) => REF_KIND_FORMS[k])) } },
    ),
  );
  return {
    type: 'object',
    properties: props,
    required: ['type', 'date', 'ref', 'why'],
    additionalProperties: false,
    allOf: [
      ...byType,
      ifThen(
        { properties: { type: { enum: ['clarified', 'amended'] } }, required: ['type'] },
        { required: ['prev'] },
      ),
      ifThen({ required: ['corrects'] }, { properties: { type: { const: 'corrected' } } }),
    ],
  };
}

function ruleSchema(): Schema {
  const version = pattern(VERSION, 'A version, such as 0.2.0.');
  const props: Record<string, Schema> = {
    id: pattern(RULE_ID, "<prefix>.<kebab-case-slug>, with its concept's prefix."),
    statement: TEXT,
    status: { enum: [...STATUSES] },
    experimental: { type: 'boolean' },
    repo: {
      type: 'boolean',
      description: 'About how the repo works: no versions, active from its built event.',
    },
    values: TEXTS,
    knob: TEXT,
    errors: TEXTS,
    code: TEXTS,
    since: version,
    target: version,
    related: TEXTS,
    supersededBy: TEXT,
    aliases: TEXTS,
    keywords: TEXTS,
    events: { type: 'array', minItems: 1, items: { $ref: '#/$defs/event' } },
  };
  missing(props, RULE_FIELDS, 'rule');
  return {
    type: 'object',
    properties: props,
    required: ['id', 'statement', 'status', 'events'],
    additionalProperties: false,
  };
}

function rulesSchema(): Schema {
  return file('rules.json', 'A rules file: rules/<concept id>.json', {
    type: 'array',
    items: { $ref: '#/$defs/rule' },
    $defs: { rule: ruleSchema(), event: eventSchema() },
  });
}

function conceptsSchema(): Schema {
  const props: Record<string, Schema> = {
    id: TEXT,
    prefix: pattern(
      CONCEPT_PREFIX,
      "Lower-case letters and digits; each rule's id starts with it.",
    ),
    name: TEXT,
    description: TEXT,
    order: { type: 'number' },
  };
  missing(props, CONCEPT_FIELDS, 'concept');
  return file('concepts.json', 'rules/concepts.json', {
    type: 'array',
    items: {
      type: 'object',
      properties: props,
      required: [...CONCEPT_FIELDS],
      additionalProperties: false,
    },
  });
}

function keywordsSchema(): Schema {
  const props: Record<string, Schema> = {
    id: pattern(KEYWORD_ID, 'kebab-case.'),
    label: TEXT,
    definition: TEXT,
    aliases: TEXTS,
  };
  missing(props, KEYWORD_FIELDS, 'keyword');
  return file('keywords.json', 'rules/keywords.json', {
    type: 'array',
    items: {
      type: 'object',
      properties: props,
      required: [...KEYWORD_FIELDS],
      additionalProperties: false,
    },
  });
}

function stateSchema(): Schema {
  return file('state.json', 'state.json, written by archeion check --record', {
    type: 'object',
    properties: {
      commit: { type: 'string', description: 'The commit the registry was last recorded at.' },
      date: { type: 'string', description: "That commit's date, ISO 8601." },
    },
  });
}

function themeSchema(): Schema {
  const hex: Schema = pattern(HEX, 'A hex colour, such as "#3050c8".');
  const font: Schema = {
    type: 'string',
    allOf: [{ pattern: '\\S' }, { pattern: SAFE_VALUE.source }],
    description: 'A font-family list, such as "Inter, sans-serif".',
  };
  const colours = Object.fromEntries(COLOUR_KEYS.map((k) => [k, hex] as const));
  const props: Record<string, Schema> = {
    $schema: { type: 'string' },
    brand: {
      type: 'object',
      properties: {
        ...colours,
        fontSans: font,
        fontMono: font,
        fontSize: px('fontSize'),
        radius: px('radius'),
        density: { enum: [...DENSITIES] },
      },
      additionalProperties: false,
    },
    dark: {
      type: 'object',
      properties: colours,
      additionalProperties: false,
      description: 'Colours for dark mode; the rest are derived from brand.',
    },
    modes: { type: 'array', items: { enum: [...MODES] }, minItems: 1, uniqueItems: true },
    tokens: {
      type: 'object',
      propertyNames: { pattern: `^(?:--ar-)?${TOKEN_NAME.source.slice(1)}` },
      additionalProperties: pattern(SAFE_VALUE),
      description:
        'Any design-system token by name: the escape hatch. Token names follow the design system, so they are not part of the format.',
    },
  };
  missing(props, THEME_SECTIONS, 'theme');
  return file('theme.json', 'theme.json', {
    type: 'object',
    properties: props,
    additionalProperties: false,
  });
}

/** Throws when a schema's properties and the fields check knows differ, either way. */
function missing(props: Record<string, Schema>, fields: ReadonlySet<string>, what: string): void {
  const have = new Set(Object.keys(props));
  const diff = [...fields]
    .filter((f) => !have.has(f))
    .concat([...have].filter((f) => !fields.has(f)));
  if (diff.length > 0)
    throw new Error(`the ${what} schema and check disagree on: ${diff.join(', ')}`);
}

/** Every schema of this format, by file name. */
export function schemas(): Record<string, Schema> {
  return {
    'archeion.json': configSchema(),
    'rules.json': rulesSchema(),
    'concepts.json': conceptsSchema(),
    'keywords.json': keywordsSchema(),
    'state.json': stateSchema(),
    'theme.json': themeSchema(),
  };
}

/** A schema file's text, as written to disk. */
export const schemaText = (s: Schema): string => `${JSON.stringify(s, null, 2)}\n`;
