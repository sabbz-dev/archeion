// `pnpm smoke`: builds the page and the specimen for a repo (the demo fixture
// by default, or the repo given as the first argument), then opens every tab
// in headless Chromium at 2 widths in both colour modes. It fails on a console
// error, a page error, a sideways scroll or an empty view. On the page it also
// opens a rule in the panel and closes it with Escape, minimises and opens the
// filter drawer, and moves As of back and to today. No pixel snapshots.
/* oxlint-disable no-await-in-loop -- one page at a time, so each run sees a fresh browser page and failures read in order */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { boardData, readBoardSources, renderBoard } from './build.ts';
import { loadConfig, useWorkspace } from './config.ts';
import { readAdrs, readRegistry, readSources } from './registry.ts';

export const WIDTHS = [1280, 400] as const;
export const THEMES = ['light', 'dark'] as const;

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'rules-smoke-'));
  const repoRoot = process.argv[2] ?? join(import.meta.dirname, '../fixtures/demo');
  const home = join(repoRoot, '.archeion');
  useWorkspace({ repoRoot, home, config: loadConfig(home) });
  const data = boardData(readRegistry(repoRoot), readAdrs(repoRoot), readSources(repoRoot));
  const pages = [
    { name: 'board', path: join(dir, 'index.html'), specimen: false },
    { name: 'specimen', path: join(dir, 'specimen.html'), specimen: true },
  ];
  for (const p of pages)
    writeFileSync(p.path, renderBoard(readBoardSources({ specimen: p.specimen }), data));

  const failures: string[] = [];
  let runs = 0;
  const browser = await chromium.launch();
  try {
    for (const page of pages)
      for (const width of WIDTHS)
        for (const theme of THEMES) {
          const tab = await browser.newPage({
            viewport: { width, height: 900 },
            colorScheme: theme,
          });
          const errors: string[] = [];
          tab.on('pageerror', (e) => errors.push(String(e)));
          tab.on('console', (m) => {
            if (m.type() === 'error') errors.push(m.text());
          });
          await tab.goto(`file://${page.path}`);
          const views = await tab.$$eval('[data-view]', (bs) =>
            bs.map((b) => (b instanceof HTMLElement ? (b.dataset['view'] ?? '') : '')),
          );
          if (views.length === 0) failures.push(`${page.name}: no tabs`);
          for (const v of views) {
            const where = `${page.name} #${v} at ${width}px, ${theme}`;
            await tab.click(`[data-view="${v}"]`);
            const overflow = await tab.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            if (overflow > 0) failures.push(`${where}: scrolls sideways by ${overflow}px`);
            const children = await tab.$eval('#view', (el) => el.childElementCount);
            if (children === 0) failures.push(`${where}: the view is empty`);
            runs++;
          }
          if (!page.specimen) {
            const fail = (f: string) => failures.push(`${page.name} at ${width}px, ${theme}: ${f}`);
            await shellRuns(tab, width, fail);
            await agendaRuns(tab, fail);
          }
          for (const e of errors) failures.push(`${page.name} at ${width}px, ${theme}: ${e}`);
          await tab.close();
        }
  } finally {
    await browser.close();
  }
  for (const f of failures) console.log(`error   ${f}`);
  console.log(
    failures.length === 0
      ? `smoke passed: ${runs} view runs`
      : `rules:smoke: ${failures.length} problem(s)`,
  );
  if (failures.length > 0) process.exitCode = 1;
}

/** The shell's own parts: the rule panel, the filter drawer and As of. */
async function shellRuns(tab: Page, width: number, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="board"]');
  const card = tab.locator('.ar-card[data-id]').first();
  if ((await card.count()) === 0) return fail('the Board has no cards');
  await card.click();
  if (await tab.locator('#panel').isHidden()) fail("the rule panel didn't open");
  if ((await tab.locator('#detail .ar-shell-rule-id').count()) !== 1) fail('the panel has no rule');
  await tab.keyboard.press('Escape');
  if (await tab.locator('#panel').isVisible()) fail("Escape didn't close the panel");

  const drawer = () =>
    tab.$eval('#body', (el) => (el instanceof HTMLElement ? el.dataset['drawer'] : ''));
  if (width > DRAWER_COVERS) {
    await tab.click('#drawer-min');
    if ((await drawer()) !== 'min') fail("the drawer didn't minimise");
    await tab.click('#drawer-open');
    if ((await drawer()) !== 'open') fail("the drawer didn't open from its rail");
  } else {
    await tab.click('#filters-btn');
    if ((await drawer()) !== 'open') fail("the Filters button didn't open the drawer");
    await tab.keyboard.press('Escape');
    if ((await drawer()) !== 'min') fail("Escape didn't close the drawer");
  }

  if ((await tab.locator('#asof').count()) === 1) {
    await tab.$eval('#asof', (el) => {
      if (!(el instanceof HTMLInputElement)) return;
      el.value = '0';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (await tab.locator('#asof-today').isHidden()) fail('As of shows no way back to today');
    if ((await tab.$eval('#view', (el) => el.childElementCount)) === 0)
      fail('the Board is empty with As of moved back');
    await tab.click('#asof-today');
    if (await tab.locator('#asof-today').isVisible()) fail("Back to today didn't return to today");
  }
}

/** The Agenda: rows, grouping by release, a row opening the panel, and j stepping to a rule. */
async function agendaRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="agenda"]');
  const rows = tab.locator('.ar-agenda-row');
  if ((await rows.count()) === 0) return fail('the Agenda has no events');
  await tab.click('[data-g="release"]');
  if ((await tab.locator('.ar-agenda-head').count()) === 0)
    fail('the Agenda has no release groups');
  await tab.click('[data-g="day"]');
  await rows.first().click();
  if (await tab.locator('#panel').isHidden()) fail("an Agenda row didn't open the rule panel");
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('j');
  if ((await tab.locator('.ar-agenda-row[aria-current="true"]').count()) === 0)
    fail("j didn't select a rule in the Agenda");
  await tab.keyboard.press('Escape');
}

/** The widest window in which the drawer covers the page (shell.css and shell.js match it). */
const DRAWER_COVERS = 760;

if (import.meta.main) await main();
