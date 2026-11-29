// `archeion build` (ADR 0002, decision 8) writes the rules folder's README.md
// and the site: `web/index.html`, one self-contained page, plus `web/rules.json`
// with the raw data. The page is board/shell.html with board/shell.css and
// shell.js, then every view's CSS and JS from board/views/ (by file name), the
// registry and the derived model inlined.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { cfg, readText, type Workspace } from './config.ts';
import { buildModel, buildSources } from './model.ts';
import {
  type Adr,
  conceptsOf,
  currentWhy,
  inForce,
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

/** The site's folder in the Archeion folder; gitignored. */
export const WEB_DIR = 'web';
/** The page's sources, next to this file. */
export const BOARD_DIR: string = join(import.meta.dirname, 'board');
/** The placeholder the data replaces; oxfmt may put a space before `null`. */
const DATA_MARK = /\/\*RULES_DATA\*\/\s*null/;
const TITLE_MARK = '/*TITLE*/';
const STYLES_MARK = '/*STYLES*/';
const SCRIPTS_MARK = '/*SCRIPTS*/';

const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function refMd(raw: string, adrs: Map<string, Adr>, sources: Sources): string {
  const ref = parseRef(raw);
  if (!ref) return cell(raw);
  const url = refUrl(ref, adrs, true, sources);
  const label = refLabel(ref, adrs, sources);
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
): string {
  const all = rulesOf(reg);
  const out: string[] = [`# ${cfg().title}`, '', cfg().readmeIntro, ''];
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
        out.push(`- ${e.date} · ${e.type} · ${refMd(e.ref, adrs, sources)} · ${e.why}${prev}`);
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
): unknown {
  const refs: Record<string, { label: string; url?: string }> = {};
  const all = rulesOf(reg);
  for (const { rule } of all)
    for (const e of rule.events) {
      const ref = parseRef(e.ref);
      if (!ref) continue;
      const url = refUrl(ref, adrs, false, sources);
      const label = refLabel(ref, adrs, sources);
      refs[e.ref] = url ? { label, url } : { label };
    }
  const keywords = keywordsOf(reg);
  const rules = all.map(({ rule }) => rule);
  const model = buildModel(rules, keywords, {
    cap: cfg().links.cap,
    symbolsIgnore: cfg().symbolsIgnore,
  });
  // readAdrs reads the ADR files in name order, so the list is in number order.
  const adrList = [...adrs.values()].map((a) => ({
    file: a.file,
    hasRules: a.rulesIds.length > 0,
  }));
  return {
    config: { title: cfg().title, rulesDir: rulesDir(), adrDir: cfg().adrDir },
    concepts: conceptsOf(reg),
    rules: all.map(({ concept, rule }) => Object.assign({}, rule, { concept })),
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
  /** The theme's webfont stylesheet, if it has one. */
  fontHref?: string;
}

const read = (p: string) => readText(p);
const inDir = (dir: string, ext: string) => {
  const files = readdirSync(dir).filter((f) => f.endsWith(ext));
  files.sort();
  return files.map((f) => read(join(dir, f)));
};

/** The design system's files, in order (ADR 0026, amended 2026-11-28). */
export const DS_CSS = ['tokens.css', 'base.css', 'layout.css', 'components.css'];
export const DS_JS = ['html.js', 'components.js', 'chart.js', 'events.js'];

/**
 * Reads the page's sources from `dir` (board/ by default): the design system with
 * the theme after its tokens, the shell, then every view in views/ by file name,
 * or the specimen in their place.
 */
export function readBoardSources(
  opts: { dir?: string; theme?: string; home?: string; specimen?: boolean } = {},
): BoardSources {
  const dir = opts.dir ?? BOARD_DIR;
  const theme = opts.theme ?? 'neutral';
  const ds = join(dir, 'ds');
  // A built-in name, or a `.css` file relative to the Archeion folder (its
  // `.json` next to it may name a webfont).
  const own = theme.endsWith('.css');
  const themeCss = own
    ? isAbsolute(theme)
      ? theme
      : resolve(opts.home ?? '.', theme)
    : join(ds, 'themes', `${theme}.css`);
  if (!existsSync(themeCss))
    throw new Error(own ? `no theme file ${theme}` : `no built-in theme "${theme}"`);
  const themeJson = own ? themeCss.replace(/\.css$/, '.json') : join(ds, 'themes', `${theme}.json`);
  const meta: unknown = existsSync(themeJson) ? JSON.parse(read(themeJson)) : {};
  const fontHref =
    typeof meta === 'object' && meta !== null && typeof Reflect.get(meta, 'fontHref') === 'string'
      ? String(Reflect.get(meta, 'fontHref'))
      : undefined;
  const [tokens, ...rest] = DS_CSS.map((f) => read(join(ds, f)));
  const views = join(dir, 'views');
  const src: BoardSources = {
    shell: read(join(dir, 'shell.html')),
    css: [
      tokens!,
      read(themeCss),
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
  if (fontHref) src.fontHref = fontHref;
  return src;
}

const escHtml = (s: string) =>
  s.replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]!);

const FONT_MARK = '<!--FONT-->';

/** The page with the title, font, styles, data and scripts inlined; `</` escaped so no value can close a script. */
export function renderBoard(src: BoardSources, data: unknown, title: string = cfg().title): string {
  const js = src.js.join('\n') + '\nRules.start();\n';
  if (!DATA_MARK.test(js)) throw new Error('board/shell.js: no /*RULES_DATA*/ null placeholder');
  for (const mark of [TITLE_MARK, STYLES_MARK, SCRIPTS_MARK])
    if (!src.shell.includes(mark)) throw new Error(`board/shell.html: no ${mark} placeholder`);
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const script = js.replace(DATA_MARK, () => json).replace(/<\/script/gi, '<\\/script');
  const font = src.fontHref
    ? `<link rel="preconnect" href="https://fonts.googleapis.com" />\n    <link rel="stylesheet" href="${escHtml(src.fontHref)}" />`
    : '';
  return src.shell
    .replace(TITLE_MARK, () => escHtml(title))
    .replace(FONT_MARK, () => font)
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
  const data = boardData(reg, adrs, readSources(ws.repoRoot));
  if (opts.base && typeof data === 'object' && data !== null) Reflect.set(data, 'base', opts.base);
  const src = readBoardSources({
    ...(opts.board === undefined ? {} : { dir: opts.board }),
    theme: cfg().theme,
    home: ws.home,
    specimen: opts.specimen ?? false,
  });
  const title = opts.specimen ? `${cfg().title} · specimen` : cfg().title;
  return { html: renderBoard(src, data, title), data };
}

/** `archeion build`: the README, then the site. Returns the files written. */
export function runBuild(ws: Workspace, opts: BuildOptions = {}): string[] {
  const written: string[] = [];
  const reg = readRegistry(ws.repoRoot);
  const adrs = readAdrs(ws.repoRoot);
  const readme = join(ws.repoRoot, readmePath());
  writeFileSync(readme, renderReadme(reg, adrs, readSources(ws.repoRoot)));
  written.push(readme);
  const out = opts.out ? resolve(opts.out) : join(ws.home, WEB_DIR);
  mkdirSync(out, { recursive: true });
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
