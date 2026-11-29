// `pnpm smoke`: builds the page and the specimen for a repo (the demo fixture
// by default, or the repo given as the first argument), then opens every tab
// in headless Chromium at 2 widths in both themes. It fails on a console
// error, a page error, a sideways scroll or an empty view, and opens one
// rule's drawer on each run. No pixel snapshots.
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
            const moved = await hiveMoves(tab);
            if (moved > 0)
              failures.push(
                `${page.name} #hive at ${width}px, ${theme}: the plot moved ${moved}px under the pointer on hover`,
              );
            // From the Board, whose cards stay put.
            await tab.click('[data-view="board"]');
            const card = tab.locator('.ar-card[data-id]').first();
            if ((await card.count()) > 0) {
              await card.click();
              if ((await tab.locator('[role="dialog"]').count()) !== 1)
                failures.push(`${page.name} at ${width}px, ${theme}: the drawer didn't open`);
              await tab.keyboard.press('Escape');
            }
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

/** A window short enough that the demo's Hive plot sits below the fold. */
const HIVE_HEIGHT = 700;

/**
 * The most the Hive plot moves while the pointer hovers its dots in turn, with
 * the plot scrolled into the middle of a short window, below the fold. A plot
 * that moves makes another dot take the hover, and the side panel flickers.
 */
async function hiveMoves(tab: Page): Promise<number> {
  await tab.click('[data-view="hive"]');
  if ((await tab.locator('.ar-hive-dot').count()) === 0) return 0;
  const size = tab.viewportSize();
  if (size) await tab.setViewportSize({ width: size.width, height: HIVE_HEIGHT });
  await tab.evaluate(() => {
    document.getElementById('ar-hive-plot')?.scrollIntoView({ block: 'center' });
  });
  const top = () => tab.$eval('#ar-hive-plot', (el) => Math.round(el.getBoundingClientRect().top));
  const start = await top();
  let most = 0;
  for (const dot of await tab.$$('.ar-hive-dot')) {
    const box = await dot.boundingBox();
    if (!box) continue;
    await tab.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    most = Math.max(most, Math.abs((await top()) - start));
  }
  await tab.mouse.move(0, 0);
  if (size) await tab.setViewportSize(size);
  return most;
}

if (import.meta.main) await main();
