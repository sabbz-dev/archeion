import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { runCheck } from './check.ts';
import { loadConfig, useWorkspace } from './config.ts';
import { LARGE, largeReleases, writeLargeFixture } from './fixture.ts';
import { readRegistry, rulesOf } from './registry.ts';

describe('the large fixture', () => {
  const root = mkdtempSync(join(tmpdir(), 'archeion-large-'));
  const made = writeLargeFixture(root);
  const home = join(root, '.archeion');
  const ws = { repoRoot: root, home, config: loadConfig(home) };
  beforeEach(() => useWorkspace(ws));

  it('is a repo archeion check passes', () => {
    expect(made).toBe(LARGE.rules);
    expect(runCheck(ws).problems).toEqual([]);
  });

  it('has the shape smoke relies on', () => {
    const events = rulesOf(readRegistry(root)).flatMap((x) => x.rule.events);
    const releases = largeReleases();
    // By release needs a second page of 31.
    expect(releases.length).toBeGreaterThan(31);
    // Every day of the full month has an event.
    const days = new Set(
      events.filter((e) => e.date.startsWith(LARGE.fullMonth)).map((e) => e.date),
    );
    expect(days.size).toBe(31);
    // The big release holds every event since the release before it: over 900.
    const big = releases.findIndex((r) => r.tag === LARGE.bigRelease);
    const from = releases[big - 1]!.date;
    const to = releases[big]!.date;
    expect(events.filter((e) => e.date > from && e.date <= to).length).toBeGreaterThan(900);
    // Every event type shows up.
    expect(new Set(events.map((e) => e.type)).size).toBeGreaterThanOrEqual(11);
  });

  it('is the same on every run', () => {
    const again = mkdtempSync(join(tmpdir(), 'archeion-large-'));
    writeLargeFixture(again);
    const file = '.archeion/rules/storage.json';
    expect(readFileSync(join(again, file), 'utf8')).toBe(readFileSync(join(root, file), 'utf8'));
  });
});
