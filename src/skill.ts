// `archeion skill` (ADR 0002, amended 2026-11-29: distributing the skill). The
// skill ships in the package as `skill/SKILL.md`, written to read well in this
// repo, with relative ADR links. Installing it points the links at the ADRs on
// GitHub at that version's tag, and stamps the copy with its version and a
// fingerprint of its own content, so a later install can tell an untouched copy
// from an edited one. The version is written only there: the skill reads it from
// its metadata (ADR 0002, amended 2026-12-07).
//
// `skill/on-request.md` holds the sections an update doesn't need. They are never
// installed: `archeion skill --print init|migrate` prints them (ADR 0013, decision 6).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { readText } from './config.ts';

/** The package's root: the folder holding `package.json`, `skill/` and `src/` or `dist/`. */
export const PACKAGE_ROOT = join(import.meta.dirname, '..');
/** The skill's source, as shipped in the package. */
export const SKILL_SOURCE = join(PACKAGE_ROOT, 'skill/SKILL.md');

/** The sections `archeion skill --print` prints, as shipped in the package. */
export const ON_REQUEST_SOURCE = join(PACKAGE_ROOT, 'skill/on-request.md');

const SKILL_FOLDER = 'archeion';
const SKILL_FILE = 'SKILL.md';
/** The shared folder of the Agent Skills standard, always written. */
const SHARED_DIR = '.agents/skills';
/** Claude Code's folder, written when the repo uses Claude Code. */
const CLAUDE_DIR = '.claude/skills';

export interface PackageInfo {
  version: string;
  /** The package's GitHub page, `https://github.com/<owner>/<repo>`. */
  repoUrl: string;
}

const get = (o: unknown, k: string): unknown =>
  typeof o === 'object' && o !== null ? Reflect.get(o, k) : undefined;

/** The version and repo URL from a package's `package.json`. */
export function packageInfo(root: string = PACKAGE_ROOT): PackageInfo {
  const pkg: unknown = JSON.parse(readText(join(root, 'package.json')));
  const version = get(pkg, 'version');
  const repo = get(pkg, 'repository');
  const url = typeof repo === 'string' ? repo : get(repo, 'url');
  if (typeof version !== 'string' || typeof url !== 'string')
    throw new Error(`${join(root, 'package.json')}: needs "version" and "repository.url"`);
  return {
    version,
    repoUrl: url
      .replace(/^git\+/, '')
      .replace(/\.git$/, '')
      .replace(/\/$/, ''),
  };
}

const FINGERPRINT_LINE = /^ {2}archeion-fingerprint: "?([^"\n]*)"?\n/m;
const VERSION_LINE = /^ {2}archeion-version: "?([^"\n]*)"?$/m;

const sha256 = (text: string): string =>
  `sha256-${createHash('sha256').update(text).digest('hex')}`;

/** The fingerprint a copy should carry: its content without the fingerprint line. */
const fingerprintOf = (text: string): string => sha256(text.replace(FINGERPRINT_LINE, ''));

/** The relative links in the source (`](../docs/adr/…)`) that installing rewrites. */
export const RELATIVE_LINK = /\]\(\.\.\/([^)\s]+)\)/g;

/**
 * The skill as installed for `info.version`: relative links pointing at GitHub
 * at the `v<version>` tag, and a `metadata` block in the frontmatter naming the
 * version and the copy's fingerprint.
 */
export function skillFor(source: string, info: PackageInfo): string {
  const body = source.replace(
    RELATIVE_LINK,
    (_m, path: string) => `](${info.repoUrl}/blob/v${info.version}/${path})`,
  );
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(body);
  if (!fm) throw new Error(`${SKILL_FILE}: no frontmatter`);
  if (/^metadata:/m.test(fm[1]!))
    throw new Error(`${SKILL_FILE}: frontmatter already has metadata`);
  const meta = `metadata:\n  archeion-version: "${info.version}"\n`;
  const unstamped = `---\n${fm[1]}\n${meta}---\n${body.slice(fm[0].length)}`;
  return unstamped.replace(meta, `${meta}  archeion-fingerprint: "${fingerprintOf(unstamped)}"\n`);
}

/** The Archeion version a copy names, or `undefined` when it names none. */
export const versionOf = (text: string): string | undefined => VERSION_LINE.exec(text)?.[1];

/** True when a copy's content still matches the fingerprint Archeion stamped on it. */
export function isUnedited(text: string): boolean {
  const fp = FINGERPRINT_LINE.exec(text)?.[1];
  return fp !== undefined && fp === fingerprintOf(text);
}

/** The names `archeion skill --print` takes. */
export const PRINT_NAMES = ['init', 'migrate'] as const;
export type PrintName = (typeof PRINT_NAMES)[number];
export const isPrintName = (name: string): name is PrintName => PRINT_NAMES.some((n) => n === name);
/** The `##` sections of `skill/on-request.md` each name prints, in order. */
const PRINTED: Record<PrintName, readonly string[]> = {
  init: ['init, step by step', 'Working in parallel'],
  migrate: ['Moving to a new format'],
};

/** The text of one name, word for word as the source has it. */
export function printedSkill(
  name: PrintName,
  source: string = readText(ON_REQUEST_SOURCE),
): string {
  const sections = source.split(/^(?=## )/m).map((s) => s.trimEnd());
  const parts = PRINTED[name].map((title) => {
    const found = sections.find((s) => s.startsWith(`## ${title}\n`));
    if (found === undefined) throw new Error(`on-request.md: no "## ${title}" section`);
    return found;
  });
  return `${parts.join('\n\n')}\n`;
}

export interface Target {
  /** The skill's folder, relative to the repo root when inside it. */
  dir: string;
  why: string;
}

/** Where `archeion skill` writes: `--dir`, or the shared folder plus Claude Code's when it's there. */
export function targets(repoRoot: string, dir?: string): Target[] {
  if (dir !== undefined) return [{ dir: join(dir, SKILL_FOLDER), why: '--dir' }];
  const out: Target[] = [
    { dir: join(SHARED_DIR, SKILL_FOLDER), why: 'the shared folder of the Agent Skills standard' },
  ];
  const claude = existsSync(join(repoRoot, '.claude'))
    ? 'found .claude/'
    : existsSync(join(repoRoot, 'CLAUDE.md'))
      ? 'found CLAUDE.md'
      : undefined;
  if (claude) out.push({ dir: join(CLAUDE_DIR, SKILL_FOLDER), why: claude });
  return out;
}

export type Outcome =
  | { kind: 'installed' | 'unchanged'; file: string; why: string }
  | { kind: 'updated'; file: string; why: string; from: string | undefined }
  | { kind: 'overwritten'; file: string; why: string }
  | { kind: 'refused'; file: string; why: string; reason: string };

/**
 * Installs the skill into the repo. An identical copy is left alone, an
 * unedited one is replaced, and an edited one is refused unless `force`.
 * When any copy is refused, nothing is written, so the folders never end up
 * on different versions.
 */
export function installSkill(
  repoRoot: string,
  opts: { dir?: string; force?: boolean; source?: string; info?: PackageInfo } = {},
): Outcome[] {
  const text = skillFor(opts.source ?? readText(SKILL_SOURCE), opts.info ?? packageInfo());
  const plan: { abs: string; outcome: Outcome }[] = targets(repoRoot, opts.dir).map((t) => {
    const abs = resolve(repoRoot, t.dir, SKILL_FILE);
    const rel = relative(repoRoot, abs);
    const file = (rel.startsWith('..') || isAbsolute(rel) ? abs : rel).split('\\').join('/');
    if (!existsSync(abs)) return { abs, outcome: { kind: 'installed', file, why: t.why } };
    const old = readText(abs);
    if (old === text) return { abs, outcome: { kind: 'unchanged', file, why: t.why } };
    if (isUnedited(old))
      return { abs, outcome: { kind: 'updated', file, why: t.why, from: versionOf(old) } };
    if (opts.force) return { abs, outcome: { kind: 'overwritten', file, why: t.why } };
    const reason =
      versionOf(old) === undefined
        ? "it wasn't written by archeion skill"
        : 'it was edited after archeion skill wrote it';
    return { abs, outcome: { kind: 'refused', file, why: t.why, reason } };
  });
  if (plan.some((p) => p.outcome.kind === 'refused')) return plan.map((p) => p.outcome);
  for (const p of plan) {
    if (p.outcome.kind === 'unchanged') continue;
    mkdirSync(dirname(p.abs), { recursive: true });
    writeFileSync(p.abs, text);
  }
  return plan.map((p) => p.outcome);
}

/** Notices for `archeion check`: a copy in the default folders naming another version. */
export function skillNotes(repoRoot: string, version: string = packageInfo().version): string[] {
  const out: string[] = [];
  for (const base of [SHARED_DIR, CLAUDE_DIR]) {
    const rel = `${base}/${SKILL_FOLDER}/${SKILL_FILE}`;
    const abs = join(repoRoot, rel);
    if (!existsSync(abs)) continue;
    const v = versionOf(readText(abs));
    if (v === version) continue;
    out.push(
      v === undefined
        ? `${rel} names no Archeion version; run archeion skill to install this version's (${version})`
        : `${rel} is the skill from Archeion ${v}, and the CLI is ${version}; run archeion skill to update it`,
    );
  }
  return out;
}

/**
 * Problems with the source before it's packaged: a relative link that opens
 * no file in the repo, or a source `skillFor` can't stamp.
 */
export function skillLinkProblems(source: string, repo: string, info: PackageInfo): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(RELATIVE_LINK)) {
    const path = m[1]!.split('#')[0]!;
    if (!existsSync(join(repo, path))) out.push(`link ../${m[1]} opens no file in the repo`);
  }
  try {
    skillFor(source, info);
  } catch (e) {
    out.push(e instanceof Error ? e.message : String(e));
  }
  return out;
}
