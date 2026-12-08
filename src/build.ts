// `archeion build` (ADR 0002, decision 8) writes the rules folder's README.md
// and the site: `web/index.html`, one self-contained page, plus `web/rules.json`
// with the raw data. The page is board/shell.html with board/shell.css and
// shell.js, then every view's CSS and JS from board/views/ (by file name), the
// registry and the derived model inlined. Building into `web/` also writes the
// Archeion folder's own `.gitignore` (holding `web/`) when it has none, so the
// repo's root `.gitignore` is never touched (ADR 0002, amended 2026-12-06).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { cfg, pageName, readText, type Workspace } from './config.ts';
import { gitIn } from './git.ts';
import { readAdrHistory } from './history.ts';
import { buildModel, buildSources } from './model.ts';
import {
  type Adr,
  type GoneAdr,
  conceptsOf,
  currentWhy,
  inForce,
  isRemoved,
  keywordsOf,
  parseRef,
  readmePath,
  readAdrs,
  readRegistry,
  readSources,
  refLabel,
  refUrl,
  type Registry,
  type Rule,
  rulesDir,
  type Sources,
  rulesOf,
} from './registry.ts';
import {
  DEFAULT_THEME,
  embeddedFonts,
  knownTokens,
  loadTheme,
  type Theme,
  THEME_FILE,
  themeCss,
  themeSummary,
} from './theme.ts';

/** The site's folder in the Archeion folder; gitignored by the folder's own `.gitignore`. */
export const WEB_DIR = 'web';
/** The Archeion folder's `.gitignore`, written by `build` when it's missing. */
export const FOLDER_GITIGNORE = '.gitignore';
/** The page's sources, next to this file. */
export const BOARD_DIR: string = join(import.meta.dirname, 'board');
/** The placeholder the data replaces; oxfmt may put a space before `null`. */
const DATA_MARK = /\/\*RULES_DATA\*\/\s*null/;
const TITLE_MARK = '/*TITLE*/';
const STYLES_MARK = '/*STYLES*/';
const SCRIPTS_MARK = '/*SCRIPTS*/';

const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function refMd(
  raw: string,
  adrs: Map<string, Adr>,
  sources: Sources,
  gone: Map<string, GoneAdr> = new Map(),
): string {
  const ref = parseRef(raw);
  if (!ref) return cell(raw);
  const url = refUrl(ref, adrs, true, sources, gone);
  const label = refLabel(ref, adrs, sources, gone);
  return url ? `[${cell(label)}](${url})` : cell(label);
}

function versionCell(r: Rule, adrs: Map<string, Adr>): string {
  const built = inForce(r);
  if (built) return `in force since ${refMd(built.ref, adrs, new Map())}`;
  if (r.since) return `since \`${r.since}\``;
  if (r.target) return `target \`${r.target}\``;
  return '';
}

/** The README: one section per concept, a table, then each rule's history. */
export function renderReadme(
  reg: Registry,
  adrs: Map<string, Adr>,
  sources: Sources = new Map(),
  gone: Map<string, GoneAdr> = new Map(),
): string {
  const all = rulesOf(reg);
  const out: string[] = [`# ${pageName(cfg())}`, '', cfg().readmeIntro, ''];
  const concepts = conceptsOf(reg);
  for (const c of concepts) {
    const rules = all.filter((x) => x.concept === c.id).map((x) => x.rule);
    out.push(`## ${c.name}`, '', `${c.description} Prefix \`${c.prefix}\`.`, '');
    if (rules.length === 0) {
      out.push('No rules yet.', '');
      continue;
    }
    out.push('| Rule | Statement | Values | Status | Version |', '| --- | --- | --- | --- | --- |');
    for (const r of rules) {
      const status = [
        r.status,
        ...(isRemoved(r) ? ['removed'] : []),
        ...(r.experimental ? ['experimental'] : []),
        ...(r.repo ? ['repo'] : []),
      ].join(', ');
      const values = (r.values ?? []).map((v) => `\`${cell(v)}\``).join(', ');
      out.push(
        `| \`${r.id}\` | ${cell(r.statement)} | ${values} | ${status} | ${versionCell(r, adrs)} |`,
      );
    }
    out.push('');
    for (const r of rules) {
      out.push(`### \`${r.id}\``, '');
      const facts: string[] = [];
      if (r.knob) facts.push(`- **Change it:** ${cell(r.knob)}`);
      if (r.errors?.length)
        facts.push(`- **Errors and events:** ${r.errors.map((e) => `\`${e}\``).join(', ')}`);
      if (r.code?.length) facts.push(`- **Code:** ${r.code.map((p) => `\`${p}\``).join(', ')}`);
      if (r.supersededBy) facts.push(`- **Superseded by:** \`${r.supersededBy}\``);
      if (r.related?.length)
        facts.push(`- **Related:** ${r.related.map((p) => `\`${p}\``).join(', ')}`);
      if (r.aliases?.length)
        facts.push(`- **Old ids:** ${r.aliases.map((p) => `\`${p}\``).join(', ')}`);
      const why = currentWhy(r);
      if (why) facts.push(`- **Why:** ${why.why}`);
      if (facts.length) out.push(...facts, '');
      out.push('History:', '');
      for (const e of r.events) {
        const prev = e.prev ? ` Before: ${e.prev}` : '';
        const corrects = e.corrects ? ` Corrects: ${e.corrects}.` : '';
        out.push(
          `- ${e.date} · ${e.type} · ${refMd(e.ref, adrs, sources, gone)} · ${e.why}${prev}${corrects}`,
        );
      }
      out.push('');
    }
  }
  return `${out.join('\n').trimEnd()}\n`;
}

/** The data the page reads: config, concepts, rules, each ref's label and link, keywords and the derived model. */
export function boardData(
  reg: Registry,
  adrs: Map<string, Adr>,
  sources: Sources = new Map(),
  gone: Map<string, GoneAdr> = new Map(),
): unknown {
  const refs: Record<string, { label: string; url?: string }> = {};
  const all = rulesOf(reg);
  for (const { rule } of all)
    for (const e of rule.events) {
      const ref = parseRef(e.ref);
      if (!ref) continue;
      const url = refUrl(ref, adrs, false, sources, gone);
      const label = refLabel(ref, adrs, sources, gone);
      refs[e.ref] = url ? { label, url } : { label };
    }
  const keywords = keywordsOf(reg);
  const rules = all.map(({ rule }) => rule);
  const model = buildModel(rules, keywords, {
    cap: cfg().links.cap,
    symbolsIgnore: cfg().symbolsIgnore,
  });
  // readAdrs sorts the ADRs by number.
  const adrList = [...adrs.values()].map((a) => ({
    file: a.file,
    hasRules: a.rulesIds.length > 0,
  }));
  return {
    config: {
      title: pageName(cfg()),
      project: cfg().project,
      mark: cfg().mark,
      rulesDir: rulesDir(),
      adrDir: cfg().adrDir,
    },
    concepts: conceptsOf(reg),
    // `removed` is derived, never stored (ADR 0011, decision 6).
    rules: all.map(({ concept, rule }) =>
      Object.assign({}, rule, { concept }, isRemoved(rule) ? { removed: true } : {}),
    ),
    refs,
    keywords,
    model: { ...model, sources: buildSources(all, adrList, model) },
  };
}

/** The page's sources, in the order they go into the page. */
export interface BoardSources {
  shell: string;
  css: string[];
  js: string[];
}

const read = (p: string) => readText(p);
const inDir = (dir: string, ext: string) => {
  const files = readdirSync(dir).filter((f) => f.endsWith(ext));
  files.sort();
  return files.map((f) => read(join(dir, f)));
};

/** The design system's files, in order (ADR 0006). The theme's CSS goes right after tokens.css. */
export const DS_CSS = ['tokens.css', 'base.css', 'layout.css', 'components.css'];
export const DS_JS = ['html.js', 'components.js', 'chart.js', 'events.js', 'range.js', 'zoom.js'];

/** Every token name a theme's `tokens` section may set, from the page's tokens.css. */
export function boardTokens(dir: string = BOARD_DIR): Set<string> {
  return knownTokens(read(join(dir, 'ds', 'tokens.css')));
}

/**
 * The theme archeion.json's `"theme"` names: a built-in one, or theme.json over the
 * archeion theme; with its problems (failing `check`) and notes (a theme.json it ignores).
 */
export function workspaceTheme(
  ws: Workspace,
  dir: string = BOARD_DIR,
): { theme: Theme; problems: string[]; notes: string[] } {
  return loadTheme(ws.home, boardTokens(dir), ws.config.theme);
}

/** The default theme's embedded fonts (ds/fonts/), one variable file per family. */
const FONT_FILES = {
  sans: { family: 'Geist', file: 'Geist-Variable.woff2' },
  mono: { family: 'Geist Mono', file: 'GeistMono-Variable.woff2' },
} as const;

/** `@font-face` rules with the fonts inlined as data URIs, for the families the theme keeps from the default. */
export function fontFaceCss(theme: Theme, dir: string = BOARD_DIR): string {
  return embeddedFonts(theme)
    .map((k) => {
      const { family, file } = FONT_FILES[k];
      const data = readFileSync(join(dir, 'ds', 'fonts', file)).toString('base64');
      return `@font-face {\n  font-family: '${family}';\n  src: url(data:font/woff2;base64,${data}) format('woff2');\n  font-weight: 100 900;\n  font-style: normal;\n  font-display: swap;\n}`;
    })
    .join('\n');
}

/**
 * Reads the page's sources from `dir` (board/ by default): the design system with
 * the theme's CSS after its tokens, the shell, then every view in views/ by file
 * name, or the specimen in their place.
 */
export function readBoardSources(
  opts: { dir?: string; theme?: Theme; specimen?: boolean } = {},
): BoardSources {
  const dir = opts.dir ?? BOARD_DIR;
  const ds = join(dir, 'ds');
  const [tokens, ...rest] = DS_CSS.map((f) => read(join(ds, f)));
  const views = join(dir, 'views');
  return {
    shell: read(join(dir, 'shell.html')),
    css: [
      fontFaceCss(opts.theme ?? DEFAULT_THEME, dir),
      tokens!,
      themeCss(opts.theme ?? DEFAULT_THEME),
      ...rest,
      read(join(dir, 'shell.css')),
      ...(opts.specimen ? [read(join(dir, 'specimen.css'))] : inDir(views, '.css')),
    ],
    js: [
      ...DS_JS.map((f) => read(join(ds, f))),
      read(join(dir, 'shell.js')),
      ...(opts.specimen ? [read(join(dir, 'specimen.js'))] : inDir(views, '.js')),
    ],
  };
}

const escHtml = (s: string) =>
  s.replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]!);

/** The page with the title, styles, data and scripts inlined; `</` escaped so no value can close a script. */
export function renderBoard(
  src: BoardSources,
  data: unknown,
  title: string = pageName(cfg()),
): string {
  const js = src.js.join('\n') + '\nRules.start();\n';
  if (!DATA_MARK.test(js)) throw new Error('board/shell.js: no /*RULES_DATA*/ null placeholder');
  for (const mark of [TITLE_MARK, STYLES_MARK, SCRIPTS_MARK])
    if (!src.shell.includes(mark)) throw new Error(`board/shell.html: no ${mark} placeholder`);
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const script = js.replace(DATA_MARK, () => json).replace(/<\/script/gi, '<\\/script');
  return src.shell
    .replace(TITLE_MARK, () => escHtml(title))
    .replace(STYLES_MARK, () => src.css.join('\n'))
    .replace(SCRIPTS_MARK, () => script);
}

export interface BuildOptions {
  /** Where the site goes; `web/` in the Archeion folder by default. */
  out?: string;
  /** The path the site is served under, such as `/decisions/`. */
  base?: string;
  /** Also write the design system's specimen page. */
  specimen?: boolean;
}

/**
 * Tells the page about the theme: which colour modes it has, so a single-mode
 * theme hides the switch, and what the Theme dialog shows (`file` is whether a
 * theme.json exists).
 */
export function withTheme(data: unknown, theme: Theme, file: boolean): void {
  if (typeof data !== 'object' || data === null) return;
  const config: unknown = Reflect.get(data, 'config');
  if (typeof config !== 'object' || config === null) return;
  Reflect.set(config, 'modes', theme.modes);
  Reflect.set(config, 'theme', themeSummary(theme, file));
}

/** The page for the current workspace, ready to serve or write. */
export function renderSite(
  ws: Workspace,
  opts: { specimen?: boolean; base?: string; board?: string } = {},
): {
  html: string;
  data: unknown;
} {
  const reg = readRegistry(ws.repoRoot);
  const adrs = readAdrs(ws.repoRoot);
  const { gone } = readAdrHistory(gitIn(ws.repoRoot), reg, adrs);
  const data = boardData(reg, adrs, readSources(ws.repoRoot), gone);
  if (opts.base && typeof data === 'object' && data !== null) Reflect.set(data, 'base', opts.base);
  const dir = opts.board ?? BOARD_DIR;
  // A theme.json with problems fails `check`; the page falls back to what parsed.
  const { theme } = workspaceTheme(ws, dir);
  withTheme(data, theme, ws.config.theme === 'custom' && existsSync(join(ws.home, THEME_FILE)));
  const src = readBoardSources({ dir, theme, specimen: opts.specimen ?? false });
  const title = opts.specimen ? `${pageName(cfg())} · specimen` : pageName(cfg());
  return { html: renderBoard(src, data, title), data };
}

/** `archeion build`: the README, then the site. Returns the files written. */
export function runBuild(ws: Workspace, opts: BuildOptions = {}): string[] {
  const written: string[] = [];
  const reg = readRegistry(ws.repoRoot);
  const adrs = readAdrs(ws.repoRoot);
  const { gone } = readAdrHistory(gitIn(ws.repoRoot), reg, adrs);
  const readme = join(ws.repoRoot, readmePath());
  writeFileSync(readme, renderReadme(reg, adrs, readSources(ws.repoRoot), gone));
  written.push(readme);
  const out = opts.out ? resolve(opts.out) : join(ws.home, WEB_DIR);
  mkdirSync(out, { recursive: true });
  const ignore = join(ws.home, FOLDER_GITIGNORE);
  if (!opts.out && !existsSync(ignore)) {
    writeFileSync(ignore, `${WEB_DIR}/\n`);
    written.push(ignore);
  }
  const site = renderSite(ws, opts.base === undefined ? {} : { base: opts.base });
  writeFileSync(join(out, 'index.html'), site.html);
  writeFileSync(join(out, 'rules.json'), `${JSON.stringify(site.data, null, 2)}\n`);
  written.push(join(out, 'index.html'), join(out, 'rules.json'));
  if (opts.specimen) {
    writeFileSync(join(out, 'specimen.html'), renderSite(ws, { specimen: true }).html);
    written.push(join(out, 'specimen.html'));
  }
  return written.map((p) => relative(process.cwd(), p) || p);
}
