// `archeion ship <version> [--date YYYY-MM-DD] [--dry]` (ADR 0002, decision
// 10), run when a version is released: every rule whose `target` is that
// version becomes active, with `since` set, a `shipped` event and no `target`.
// The event's date is `--date` when given, the `v<version>` tag's when the tag
// exists, and today otherwise, with a warning. The event goes in date order, so
// a backdated `--date` keeps the events oldest first. Then the README is
// rebuilt. `--dry` lists what would change and writes nothing.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderReadme } from './build.ts';
import type { Workspace } from './config.ts';
import { gitIn } from './git.ts';
import { readAdrHistory } from './history.ts';
import {
  readmePath,
  readAdrs,
  readSources,
  readRegistry,
  type Registry,
  type Rule,
  rulesIn,
} from './registry.ts';

/** Ships `version` in place; returns the ids shipped, by file. */
export function ship(reg: Registry, version: string, date: string): Map<string, string[]> {
  const shipped = new Map<string, string[]>();
  for (const f of reg.files) {
    if (!Array.isArray(f.data)) continue;
    f.data = rulesIn(f.data).map((r) => {
      // Repo rules have no versions (amended 2026-11-27).
      if (r.repo === true || r.target !== version) return r;
      shipped.set(f.path, [...(shipped.get(f.path) ?? []), r.id]);
      return shippedRule(r, version, date);
    });
  }
  return shipped;
}

/** The rule as active from `version`, keeping the field order of the ADR's table. */
function shippedRule(r: Rule, version: string, date: string): Rule {
  const out: Rule = { id: r.id, statement: r.statement, status: 'active', events: [] };
  if (r.experimental !== undefined) out.experimental = r.experimental;
  if (r.values) out.values = r.values;
  if (r.knob) out.knob = r.knob;
  if (r.errors) out.errors = r.errors;
  if (r.code) out.code = r.code;
  if (r.keywords) out.keywords = r.keywords;
  out.since = version;
  if (r.related) out.related = r.related;
  if (r.supersededBy) out.supersededBy = r.supersededBy;
  if (r.aliases) out.aliases = r.aliases;
  // Re-set so `events` comes last when written.
  delete (out as Partial<Rule>).events;
  out.events = inDateOrder(r.events, {
    type: 'shipped',
    date,
    ref: `v${version}`,
    why: `First released in ${version}.`,
  });
  return out;
}

/** `events` with `e` inserted after every event dated on or before it, so the list stays oldest first. */
export function inDateOrder(events: Rule['events'], e: Rule['events'][number]): Rule['events'] {
  let at = events.length;
  while (at > 0 && events[at - 1]!.date > e.date) at--;
  return [...events.slice(0, at), e, ...events.slice(at)];
}

function tagDate(root: string, tag: string): string | undefined {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%as', tag], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || undefined;
  } catch {
    return undefined;
  }
}

export interface ShipResult {
  date: string;
  /** Where the date came from: `--date`, the `v<version>` tag, or today because neither was there. */
  dateFrom: 'flag' | 'tag' | 'today';
  /** Ids shipped, by registry file. */
  shipped: Map<string, string[]>;
  /** The files written; empty on a dry run. */
  written: string[];
}

/** `archeion ship`: ships `version` in the registry, or only reports with `dry`. */
export function runShip(
  ws: Workspace,
  opts: { version: string; date?: string; dry?: boolean },
): ShipResult {
  const root = ws.repoRoot;
  const tagged = opts.date === undefined ? tagDate(root, `v${opts.version}`) : undefined;
  const dateFrom: ShipResult['dateFrom'] =
    opts.date !== undefined ? 'flag' : tagged !== undefined ? 'tag' : 'today';
  const date = opts.date ?? tagged ?? new Date().toISOString().slice(0, 10);
  const reg = readRegistry(root);
  const shipped = ship(reg, opts.version, date);
  const written: string[] = [];
  if (opts.dry) return { date, dateFrom, shipped, written };
  for (const f of reg.files) {
    if (!shipped.has(f.path)) continue;
    writeFileSync(join(root, f.path), `${JSON.stringify(f.data, null, 2)}\n`);
    written.push(f.path);
  }
  if (written.length > 0) {
    const adrs = readAdrs(root);
    const { gone } = readAdrHistory(gitIn(root), reg, adrs);
    writeFileSync(join(root, readmePath()), renderReadme(reg, adrs, readSources(root), gone));
    written.push(readmePath());
  }
  return { date, dateFrom, shipped, written };
}
