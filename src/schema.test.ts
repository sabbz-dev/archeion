// The JSON Schemas (ADR 0011, decision 4) against the code: the committed files match
// what src/schema.ts builds, and no schema rejects a registry `archeion check` accepts.
// The validator below is the test's own and covers only the keywords the schemas use;
// the CLI never validates against a schema. Step F's script-built git fixtures extend
// the agreement cases.
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from './check.ts';
import { loadConfig, parseConfig, readText, type Workspace, useWorkspace } from './config.ts';
import { writeLargeFixture } from './fixture.ts';
import { CHECK_IDS } from './ids.ts';
import { NOT_RULE_FILES } from './registry.ts';
import { SCHEMA_DIR, type Schema, schemas } from './schema.ts';
import { knownTokens, parseTheme } from './theme.ts';

const ROOT = join(import.meta.dirname, '..');
/** The keywords the validator below reads; a schema using any other fails a test. */
const KEYWORDS = new Set(
  [
    '$schema $id $defs $ref title description',
    'type enum const pattern minLength minimum maximum',
    'properties required additionalProperties propertyNames',
    'items minItems uniqueItems allOf anyOf not if then',
  ].flatMap((line) => line.split(' ')),
);

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
type Rec = Record<string, unknown>;
/** The objects in a parsed JSON array; none when it isn't one. */
const records = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
/** An edit to a parsed format file, for the cases both check and the schema reject. */
type Edit = (v: unknown) => unknown;
/** An edit to every object of an array file. */
const onEach =
  (f: (r: Rec) => void): Edit =>
  (v) => {
    const all = records(v);
    for (const r of all) f(r);
    return all;
  };
/** An edit to the first rule of a rules file. */
const onRule =
  (f: (r: Rec) => void): Edit =>
  (v) => {
    const rules = records(v);
    f(rules[0]!);
    return rules;
  };
/** An edit to the first event of the first rule. */
const onEvent = (f: (e: Rec) => void): Edit => onRule((r) => f(records(r['events'])[0]!));
const typeOf = (v: unknown): string =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;

/** The errors `value` has against `schema`; none when it's valid. */
function validate(schema: unknown, value: unknown, root: Schema, at = ''): string[] {
  if (!isRec(schema)) return [];
  const out: string[] = [];
  const bad = (m: string) => out.push(`${at || '/'}: ${m}`);
  const sub = (s: unknown, v: unknown, p = at) => validate(s, v, root, p);
  const ref = schema['$ref'];
  if (typeof ref === 'string') {
    const name = /^#\/\$defs\/(.+)$/.exec(ref)?.[1];
    const defs = root['$defs'];
    if (name === undefined || !isRec(defs)) throw new Error(`unsupported $ref ${ref}`);
    out.push(...sub(defs[name], value));
  }
  const t = schema['type'];
  if (typeof t === 'string') {
    const ok = t === 'integer' ? Number.isInteger(value) : typeOf(value) === t;
    if (!ok) return [...out, `${at || '/'}: must be ${t}`];
  }
  if (Array.isArray(schema['enum']) && !schema['enum'].some((e) => e === value))
    bad(`must be one of ${JSON.stringify(schema['enum'])}`);
  if ('const' in schema && schema['const'] !== value)
    bad(`must be ${JSON.stringify(schema['const'])}`);
  if (typeof value === 'string') {
    if (typeof schema['pattern'] === 'string' && !new RegExp(schema['pattern'], 'u').test(value))
      bad(`must match ${schema['pattern']}`);
    if (typeof schema['minLength'] === 'number' && value.length < schema['minLength'])
      bad('too short');
  }
  if (typeof value === 'number') {
    if (typeof schema['minimum'] === 'number' && value < schema['minimum']) bad('too small');
    if (typeof schema['maximum'] === 'number' && value > schema['maximum']) bad('too large');
  }
  if (Array.isArray(value)) {
    if (typeof schema['minItems'] === 'number' && value.length < schema['minItems'])
      bad('too few items');
    if (
      schema['uniqueItems'] === true &&
      new Set(value.map((x) => JSON.stringify(x))).size !== value.length
    )
      bad('items must be unique');
    if (schema['items'] !== undefined)
      value.forEach((x, i) => out.push(...sub(schema['items'], x, `${at}/${i}`)));
  }
  if (isRec(value)) {
    const props = isRec(schema['properties']) ? schema['properties'] : {};
    for (const k of Array.isArray(schema['required']) ? schema['required'] : [])
      if (typeof k === 'string' && !(k in value)) bad(`missing "${k}"`);
    for (const [k, v] of Object.entries(value)) {
      if (schema['propertyNames'] !== undefined && sub(schema['propertyNames'], k).length > 0)
        bad(`bad key "${k}"`);
      if (k in props) out.push(...sub(props[k], v, `${at}/${k}`));
      else if (schema['additionalProperties'] === false) bad(`unknown key "${k}"`);
      else if (schema['additionalProperties'] !== undefined)
        out.push(...sub(schema['additionalProperties'], v, `${at}/${k}`));
    }
  }
  if (Array.isArray(schema['allOf'])) for (const s of schema['allOf']) out.push(...sub(s, value));
  if (Array.isArray(schema['anyOf']) && !schema['anyOf'].some((s) => sub(s, value).length === 0))
    bad('matches none of anyOf');
  if (schema['not'] !== undefined && sub(schema['not'], value).length === 0) bad('matches not');
  if (schema['if'] !== undefined && sub(schema['if'], value).length === 0)
    out.push(...sub(schema['then'], value));
  return out;
}

const ALL = schemas();
const errors = (name: string, value: unknown) => validate(ALL[name], value, ALL[name]!);
const readJson = (path: string): unknown => JSON.parse(readText(path));

/** Every keyword any schema uses, so the validator above can't skip one silently. */
function keywordsIn(s: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(s)) for (const x of s) keywordsIn(x, out);
  else if (isRec(s))
    for (const [k, v] of Object.entries(s)) {
      out.add(k);
      if (k === 'properties' || k === '$defs')
        for (const x of Object.values(isRec(v) ? v : {})) keywordsIn(x, out);
      else if (k !== 'enum' && k !== 'const' && k !== 'required') keywordsIn(v, out);
    }
  return out;
}

describe('the JSON Schemas', () => {
  it('are committed as src/schema.ts builds them: run pnpm schemas', () => {
    const dir = join(ROOT, SCHEMA_DIR);
    expect(readdirSync(dir).toSorted()).toEqual(Object.keys(ALL).toSorted());
    for (const [name, s] of Object.entries(ALL)) expect(readJson(join(dir, name)), name).toEqual(s);
  });

  it('name their $id under sabbz.dev and use only keywords the test validator knows', () => {
    for (const [name, s] of Object.entries(ALL)) {
      expect(s['$id']).toBe(`https://sabbz.dev/archeion/schema/v1/${name}`);
      for (const k of keywordsIn(s)) expect(KEYWORDS, `${name}: ${k}`).toContain(k);
    }
  });

  it('ship in the npm package', () => {
    const pkg = readJson(join(ROOT, 'package.json'));
    expect(isRec(pkg) && pkg['files']).toContain('schema/');
  });
});

/** A registry's format files, read the way check finds them, and the schema each meets. */
function formatFiles(home: string): { name: string; file: string; value: unknown }[] {
  const out: { name: string; file: string; value: unknown }[] = [];
  const add = (name: string, path: string) => {
    if (existsSync(path)) out.push({ name, file: path, value: readJson(path) });
  };
  add('archeion.json', join(home, 'archeion.json'));
  add('state.json', join(home, 'state.json'));
  add('theme.json', join(home, 'theme.json'));
  add('concepts.json', join(home, 'rules', 'concepts.json'));
  add('keywords.json', join(home, 'rules', 'keywords.json'));
  for (const f of readdirSync(join(home, 'rules')))
    if (f.endsWith('.json') && !NOT_RULE_FILES.has(f)) add('rules.json', join(home, 'rules', f));
  return out;
}

const workspace = (root: string): Workspace => {
  const home = join(root, '.archeion');
  return { repoRoot: root, home, config: loadConfig(home) };
};
const formatProblems = (ws: Workspace) => {
  useWorkspace(ws);
  return runCheck(ws).problems.filter((p) => CHECK_IDS[p.id].class === 'format');
};

describe('the schemas and check agree', () => {
  const large = mkdtempSync(join(tmpdir(), 'archeion-schema-large-'));
  writeLargeFixture(large);
  const registries = {
    'the demo fixture': join(ROOT, 'fixtures/demo'),
    'the large fixture': large,
    "Archeion's own registry": ROOT,
  };

  for (const [what, root] of Object.entries(registries))
    it(`on ${what}: check finds no format problem, and every schema accepts its file`, () => {
      expect(formatProblems(workspace(root))).toEqual([]);
      const files = formatFiles(join(root, '.archeion'));
      expect(files.length).toBeGreaterThan(3);
      for (const f of files) expect(errors(f.name, f.value), f.file).toEqual([]);
    });

  it('on a custom theme.json that check accepts', () => {
    const known = knownTokens(readText(join(ROOT, 'src/board/ds/tokens.css')));
    const token = [...known].toSorted()[0]!;
    const theme = {
      $schema: 'https://sabbz.dev/archeion/schema/v1/theme.json',
      brand: {
        accent: '#0a7d5a',
        fontSans: 'Inter, sans-serif',
        fontSize: 15,
        radius: 4,
        density: 'roomy',
      },
      dark: { background: '#101418' },
      modes: ['dark', 'light'],
      tokens: { [token]: '#c2410c', [`--ar-${token}`]: '1px' },
    };
    expect(parseTheme(theme, known).problems).toEqual([]);
    expect(errors('theme.json', theme)).toEqual([]);
  });

  // Each case breaks one file of the demo fixture in a way check rejects for its shape;
  // the schema for that file must reject it too.
  const RULES = 'rules/api.json';
  const BROKEN: [string, string, Edit][] = [
    ['a rule with an unknown field', RULES, onRule((r) => (r['owner'] = 'me'))],
    ['a rule with an unknown status', RULES, onRule((r) => (r['status'] = 'done'))],
    ['a rule with an empty statement', RULES, onRule((r) => (r['statement'] = ' '))],
    ['a rule id that is not <prefix>.<slug>', RULES, onRule((r) => (r['id'] = 'Api_Thing'))],
    ['a rule with no events', RULES, onRule((r) => (r['events'] = []))],
    ['a target that is not a version', RULES, onRule((r) => (r['target'] = 'next'))],
    ['related that is not a list', RULES, onRule((r) => (r['related'] = 'api.x'))],
    ['an event with an unknown type', RULES, onEvent((e) => (e['type'] = 'merged'))],
    ['an event with a bad date', RULES, onEvent((e) => (e['date'] = '7 Dec 2026'))],
    ['an event with no why', RULES, onEvent((e) => delete e['why'])],
    ['a ref in no known form', RULES, onEvent((e) => (e['ref'] = 'see ADR 7'))],
    [
      'a decided event citing a tag',
      RULES,
      onEvent((e) => {
        e['type'] = 'decided';
        e['ref'] = 'v1.0.0';
      }),
    ],
    [
      'corrects on a decided event',
      RULES,
      onEvent((e) => {
        e['type'] = 'decided';
        e['corrects'] = 'decided 2026-01-01';
      }),
    ],
    [
      'an amended event with no prev',
      RULES,
      onEvent((e) => {
        e['type'] = 'amended';
        delete e['prev'];
      }),
    ],
    ['a rules file that is not an array', RULES, () => ({ rules: [] })],
    ['a concept with no order', 'rules/concepts.json', onEach((c) => delete c['order'])],
    ['a concept prefix with capitals', 'rules/concepts.json', onEach((c) => (c['prefix'] = 'API'))],
    [
      'a keyword that is not kebab-case',
      'rules/keywords.json',
      () => [{ id: 'Not Kebab', label: 'x', definition: 'y', aliases: [] }],
    ],
  ];

  for (const [what, rel, edit] of BROKEN)
    it(`both reject ${what}`, () => {
      const root = mkdtempSync(join(tmpdir(), 'archeion-schema-broken-'));
      cpSync(join(ROOT, 'fixtures/demo'), root, { recursive: true });
      const path = join(root, '.archeion', rel);
      writeFileSync(path, JSON.stringify(edit(readJson(path)), null, 2));
      expect(formatProblems(workspace(root)), 'check').not.toEqual([]);
      const name =
        rel.startsWith('rules/') && !rel.endsWith('concepts.json') && !rel.endsWith('keywords.json')
          ? 'rules.json'
          : rel.slice('rules/'.length);
      expect(errors(name, readJson(path)), 'schema').not.toEqual([]);
    });

  const CONFIGS: [string, Record<string, unknown>][] = [
    ['an unknown key', { colour: 'blue' }],
    ['the old "title" key', { title: 'Demo' }],
    ['a newer formatVersion', { formatVersion: 2 }],
    ['a theme it has no look for', { theme: 'dark' }],
    ['"adr" as a source kind', { sources: { adr: 'docs/adr' } }],
    ['an empty source folder', { sources: { rfc: '' } }],
    ['an unknown github field', { github: { owner: 'a', repo: 'b', branch: 'main' } }],
    ['an unknown adr.hints list', { adr: { hints: { maybe: ['perhaps'] } } }],
  ];
  for (const [what, raw] of CONFIGS)
    it(`both reject an archeion.json with ${what}`, () => {
      expect(() => parseConfig(raw)).toThrow();
      expect(errors('archeion.json', raw)).not.toEqual([]);
    });

  const THEMES: [string, Record<string, unknown>][] = [
    ['an unknown section', { colours: {} }],
    ['a colour that is not hex', { brand: { accent: 'green' } }],
    ['a font size out of range', { brand: { fontSize: 40 } }],
    ['a dark font', { dark: { fontSans: 'Inter' } }],
    ['no modes', { modes: [] }],
    ['a token value that could close a rule', { tokens: { 'chart-slot-3': 'red; }' } }],
  ];
  for (const [what, raw] of THEMES)
    it(`both reject a theme.json with ${what}`, () => {
      const known = knownTokens(readText(join(ROOT, 'src/board/ds/tokens.css')));
      expect(parseTheme(raw, known).problems).not.toEqual([]);
      expect(errors('theme.json', raw)).not.toEqual([]);
    });

  it('the validator itself rejects what it should', () => {
    expect(errors('state.json', [])).not.toEqual([]);
    expect(errors('state.json', { commit: 'abc', date: '2026-12-08T00:00:00Z' })).toEqual([]);
    expect(readFileSync(join(ROOT, SCHEMA_DIR, 'rules.json'), 'utf8')).toContain('"$defs"');
  });
});
