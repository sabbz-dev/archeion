// The large fixture: a whole Archeion repo at the scale ADR 0008 promises (2,000
// rules), written into a folder for smoke and for a look with `pnpm dev`. Every
// number comes from a seeded generator, so two runs write the same repo.
//
// Its shape exercises every limit the page has:
// - 2,000 rules in 8 concepts, with keywords, related rules and code paths;
//   one code file shared by rules of every concept, too common to draw;
// - 35 releases: every 4 days from June to September, none in October, v1.0.0
//   on 31 October, then weekly in November, so By release has a second page and
//   v1.0.0 holds every October event (about 900);
// - events from June to November, every day of October among them, so a month
//   page has all its days;
// - every event type, with ADR, RFC, issue and tag refs that all resolve.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { slug } from './adr.ts';
import { renderReadme } from './build.ts';
import { parseConfig, useWorkspace } from './config.ts';
import { readAdrs, readRegistry, readSources, type Rule, type RuleEvent } from './registry.ts';

/** The fixture's size and span; tests and smoke read them to know what to expect. */
export const LARGE = {
  rules: 2000,
  concepts: 8,
  start: '2026-06-01',
  end: '2026-11-28',
  /** The release that holds every October event. */
  bigRelease: 'v1.0.0',
  /** The month with an event on every day. */
  fullMonth: '2026-10',
} as const;

const CONCEPTS = [
  ['storage', 'store', 'Storage', 'How data is kept on disk.'],
  ['api', 'api', 'API', 'The public HTTP API.'],
  ['auth', 'auth', 'Auth', 'Who may do what.'],
  ['billing', 'bill', 'Billing', 'Plans, invoices and payments.'],
  ['search', 'search', 'Search', 'Indexing and queries.'],
  ['sync', 'sync', 'Sync', 'Keeping devices in step.'],
  ['ui', 'ui', 'UI', 'What people see and touch.'],
  ['ops', 'ops', 'Operations', 'Deploys, alerts and on-call.'],
] as const;

const KEYWORDS = [
  'durability',
  'latency',
  'errors',
  'privacy',
  'limits',
  'caching',
  'retries',
  'versioning',
  'audit',
  'offline',
  'accessibility',
  'migration',
  'quotas',
  'consistency',
  'observability',
  'security',
] as const;

const NOUNS = [
  'request',
  'record',
  'session',
  'batch',
  'index',
  'token',
  'invoice',
  'device',
  'report',
  'queue',
  'snapshot',
  'export',
  'webhook',
  'job',
  'page',
  'cursor',
] as const;
const VERBS = [
  'is retried',
  'is logged',
  'expires',
  'is cached',
  'is signed',
  'is compressed',
  'is rate-limited',
  'is validated',
  'is replayed',
  'is archived',
] as const;
const WHEN = [
  'after 30 seconds',
  'on every write',
  'once a day',
  'before it is sent',
  'when the user signs out',
  'at most 3 times',
  'within 200 ms',
  'per tenant',
] as const;

/** Mulberry32: a small seeded generator, so the fixture is the same on every run. */
function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A file every concept's rules name now and then: a code key too common to draw. */
const SHARED_FILE = 'src/shared/config.ts';
const DAY = 86_400_000;
const toDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const addDays = (d: string, n: number): string => toDate(Date.parse(d) + n * DAY);
const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** The releases, oldest first. */
export function largeReleases(): { tag: string; date: string }[] {
  const out: { tag: string; date: string }[] = [];
  let minor = 1;
  for (let d = '2026-06-04'; d <= '2026-09-30'; d = addDays(d, 4))
    out.push({ tag: `v0.${minor++}.0`, date: d });
  out.push({ tag: LARGE.bigRelease, date: '2026-10-31' });
  minor = 1;
  for (let d = '2026-11-07'; d <= LARGE.end; d = addDays(d, 7))
    out.push({ tag: `v1.${minor++}.0`, date: d });
  return out;
}

/** One ADR section a set of events points at. */
interface Section {
  heading: string;
  ids: string[];
  /** Under `## Decision` (numbered) or a heading of its own (amended, clarified). */
  numbered: boolean;
}

const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;

/** Writes the large fixture into `dir` (which should be empty) and returns its rule count. */
export function writeLargeFixture(dir: string): number {
  const rand = prng(20_261_130);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const releases = largeReleases();
  const releaseOn = (d: string) => releases.find((r) => r.date >= d);
  const span = daysBetween(LARGE.start, LARGE.end);
  const latestVersion = releases.at(-1)!.tag.slice(1);
  const targetVersion = '2.0.0';

  // Each ADR covers one week; each RFC one month. Sections fill as events are made.
  const adrOf = (d: string) => 1 + Math.floor(daysBetween(LARGE.start, d) / 7);
  const adrs = new Map<number, Map<string, Section>>();
  const section = (d: string, label: string, numbered: boolean, id: string): string => {
    // An event after the end is dropped, so it adds no section and names no rule.
    if (d > LARGE.end) return `adr/${String(adrOf(d)).padStart(4, '0')}#dropped`;
    const n = adrOf(d);
    const secs = adrs.get(n) ?? new Map<string, Section>();
    adrs.set(n, secs);
    const key = numbered ? label : `${label} ${d}`;
    let s = secs.get(key);
    if (!s) {
      const count = [...secs.values()].filter((x) => x.numbered).length;
      const heading = numbered ? `${count + 1}. ${label}` : `${label} ${d}: changes from review`;
      s = { heading, ids: [], numbered };
      secs.set(key, s);
    }
    if (!s.ids.includes(id)) s.ids.push(id);
    return `adr/${String(n).padStart(4, '0')}#${slug(s.heading)}`;
  };
  const rfcs = new Map<string, Set<string>>();
  const rfcRef = (d: string, topic: string): string => {
    const month = d.slice(0, 7);
    const set = rfcs.get(month) ?? new Set<string>();
    rfcs.set(month, set);
    set.add(topic);
    return `rfc/${rfcNumber(month)}#${slug(topic)}`;
  };
  let issue = 100;
  const nextIssue = () => `#${issue++}`;

  const files = new Map<string, Rule[]>();
  const codeFiles = new Set<string>();
  const perConcept = LARGE.rules / LARGE.concepts;
  let made = 0;
  for (const [concept, prefix] of CONCEPTS) {
    const rules: Rule[] = [];
    for (let i = 0; i < perConcept; i++) {
      const id = `${prefix}.${pick(NOUNS)}-${String(i + 1).padStart(3, '0')}`;
      const noun = id.split('.')[1]!.replace(/-\d+$/, '');
      const statement = `A ${concept} ${noun} ${pick(VERBS)} ${pick(WHEN)}.`;
      const d0 = addDays(LARGE.start, Math.floor(rand() * (span - 2)));
      const events: RuleEvent[] = [];
      const ev = (e: RuleEvent) => {
        if (e.date <= LARGE.end) events.push(e);
      };
      const rule: Rule = { id, statement, status: 'decided', events };
      const roll = rand();
      if (roll < 0.1) {
        rule.status = 'proposed';
        ev({
          type: 'proposed',
          date: d0,
          ref: rfcRef(d0, `${concept} ${noun}`),
          why: `Open question on the ${noun}.`,
        });
      } else if (roll < 0.15) {
        rule.status = 'rejected';
        ev({
          type: 'rejected',
          date: d0,
          ref: section(d0, 'Alternatives rejected', true, id),
          why: `Too costly for what the ${noun} gains.`,
        });
      } else {
        ev({
          type: 'decided',
          date: d0,
          ref: section(d0, `Decide the ${concept} rules`, true, id),
          why: `The ${noun} needed a fixed behaviour.`,
        });
        const built = addDays(d0, 1 + Math.floor(rand() * 5));
        const rel = releaseOn(built);
        if (roll < 0.25 || !rel || built > LARGE.end) {
          rule.target = targetVersion;
          if (roll >= 0.2)
            ev({ type: 'built', date: built, ref: nextIssue(), why: `First cut of the ${noun}.` });
        } else if (roll < 0.3) {
          rule.status = 'withdrawn';
          const w = addDays(d0, 2 + Math.floor(rand() * 10));
          ev({
            type: 'withdrawn',
            date: w > LARGE.end ? LARGE.end : w,
            ref: section(w > LARGE.end ? LARGE.end : w, 'Withdrawn rules', true, id),
            why: 'Nobody needed it after all.',
          });
        } else {
          ev({ type: 'built', date: built, ref: nextIssue(), why: `The ${noun} code.` });
          ev({
            type: 'shipped',
            date: rel.date,
            ref: rel.tag,
            why: `First released in ${rel.tag.slice(1)}.`,
          });
          rule.status = 'active';
          rule.since = rel.tag.slice(1);
          let at = rel.date;
          const later = (n: number) => (at = addDays(at, 1 + Math.floor(rand() * n)));
          const more = rand();
          if (more < 0.2) {
            later(20);
            ev({
              type: 'amended',
              date: at,
              ref: section(at, 'Amended', false, id),
              why: 'Review asked for a tighter bound.',
              prev: statement.replace(/\.$/, ', roughly.'),
            });
          } else if (more < 0.3) {
            later(20);
            ev({
              type: 'clarified',
              date: at,
              ref: section(at, 'Clarified', false, id),
              why: 'The wording read two ways.',
              prev: statement.replace(/^A /, 'Any '),
            });
          } else if (more < 0.35) {
            later(20);
            ev({
              type: 'reopened',
              date: at,
              ref: nextIssue(),
              why: 'A bug report questioned it.',
            });
            later(5);
            ev({
              type: 'corrected',
              date: at,
              ref: section(at, 'Corrections', true, id),
              why: 'The code had drifted from the decision.',
            });
          }
        }
        if (rule.status !== 'decided') delete rule.target;
      }
      // Optional facts, so every panel section and filter has something.
      if (rand() < 0.4)
        rule.keywords = [pick(KEYWORDS), pick(KEYWORDS)].filter((k, j, a) => a.indexOf(k) === j);
      if (rand() < 0.3) {
        const path = `src/${concept}/${noun}.ts`;
        codeFiles.add(path);
        rule.code = [path];
      }
      // Every 25th rule of each concept also names one shared file, so a code key is too
      // common to draw across concepts (the Hive lists it, and draws it on request).
      if (i % 25 === 0) {
        codeFiles.add(SHARED_FILE);
        rule.code = [...(rule.code ?? []), SHARED_FILE];
      }
      if (rand() < 0.1) rule.values = [pick(WHEN)];
      if (i > 0 && rand() < 0.2) rule.related = [rules[Math.floor(rand() * i)]!.id];
      if (rule.events.length === 0) continue;
      rules.push(rule);
      made++;
    }
    // A few active rules are superseded by a later one in the same concept.
    const active = rules.filter((r) => r.status === 'active');
    for (let k = 0; k + 1 < active.length && k < 40; k += 2) {
      const old = active[k]!;
      const by = active[k + 1]!;
      const a = old.events.at(-1)!.date;
      const b = by.events.at(-1)!.date;
      const d = a > b ? a : b;
      if (d >= LARGE.end) continue;
      const at = addDays(d, 1);
      old.status = 'superseded';
      old.supersededBy = by.id;
      old.events.push({
        type: 'superseded',
        date: at,
        ref: section(at, 'Superseded rules', true, old.id),
        why: `Replaced by ${by.id}.`,
      });
    }
    files.set(concept, rules);
  }

  // The repo itself.
  const home = join(dir, '.archeion');
  const rulesDir = join(home, 'rules');
  mkdirSync(rulesDir, { recursive: true });
  mkdirSync(join(dir, 'docs/adr'), { recursive: true });
  mkdirSync(join(dir, 'docs/rfcs'), { recursive: true });
  const config = {
    project: 'Large',
    adrDir: 'docs/adr',
    sources: { rfc: 'docs/rfcs' },
    rulesLinesFrom: '0001',
    github: { owner: 'example', repo: 'large' },
  };
  writeFileSync(join(home, 'archeion.json'), json(config));
  writeFileSync(
    join(rulesDir, 'concepts.json'),
    json(
      CONCEPTS.map(([id, prefix, name, description], order) => ({
        id,
        prefix,
        name,
        description,
        order: order + 1,
      })),
    ),
  );
  writeFileSync(
    join(rulesDir, 'keywords.json'),
    json(
      KEYWORDS.map((id) => ({
        id,
        label: id[0]!.toUpperCase() + id.slice(1),
        definition: `Rules about ${id}.`,
        aliases: [],
      })),
    ),
  );
  for (const [concept, rules] of files)
    writeFileSync(join(rulesDir, `${concept}.json`), json(rules));
  for (const [n, secs] of adrs) {
    const num = String(n).padStart(4, '0');
    const date = addDays(LARGE.start, (n - 1) * 7);
    const out = [
      `# ADR ${num}: Week of ${date}`,
      '',
      '- **Status:** Accepted',
      `- **Date:** ${date}`,
      '',
      '## Context',
      '',
      `What came up in the week of ${date}.`,
      '',
      '## Decision',
      '',
    ];
    const line = (s: Section) => [
      `### ${s.heading}`,
      '',
      'As agreed in review.',
      '',
      `Rules: ${s.ids.map((x) => `\`${x}\``).join(', ')}`,
      '',
    ];
    for (const s of secs.values()) if (s.numbered) out.push(...line(s));
    for (const s of secs.values()) if (!s.numbered) out.push(...line(s));
    writeFileSync(join(dir, 'docs/adr', `${num}-week-of-${date}.md`), out.join('\n'));
  }
  for (const [month, topics] of rfcs) {
    const out = [
      `# RFC ${rfcNumber(month)}: Proposals for ${month}`,
      '',
      '- **Status:** Draft',
      '',
    ];
    for (const t of topics) out.push(`## ${t}`, '', 'Open for comment.', '');
    writeFileSync(
      join(dir, 'docs/rfcs', `${rfcNumber(month)}-proposals-${month}.md`),
      out.join('\n'),
    );
  }
  for (const path of codeFiles) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), `// ${path}\nexport {};\n`);
  }
  writeFileSync(
    join(dir, 'package.json'),
    json({ name: 'large', private: true, version: latestVersion }),
  );

  // The generated README, as `archeion build` writes it, so `archeion check` passes.
  useWorkspace({ repoRoot: dir, home, config: parseConfig(config) });
  writeFileSync(
    join(rulesDir, 'README.md'),
    renderReadme(readRegistry(dir), readAdrs(dir), readSources(dir)),
  );
  return made;
}

/** An RFC per month, numbered from June. */
function rfcNumber(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return String((y! - 2026) * 12 + m! - 5).padStart(4, '0');
}
