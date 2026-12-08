// The literal ban (ADR 0006, decision 3): outside the token files, the page's
// sources may not write a colour, a font size, a font family or a spacing
// value; they use tokens. In scripts that includes chart geometry: any number
// but 0, 1 and 2 in code fails unless its line says why it isn't geometry.
// scripts/literals.ts runs it on src/board/.
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { readText } from './config.ts';

/** A literal where a token belongs. */
export interface LiteralProblem {
  file: string;
  message: string;
}

/** The one allowlist: paths under the board folder where literals live. */
export const LITERAL_ALLOW: readonly string[] = ['ds/tokens.css'];

const BANNED: { what: string; re: RegExp }[] = [
  { what: 'a hex colour', re: /(?<![&\w])#[0-9a-fA-F]{3,8}\b/ },
  { what: 'a colour function', re: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(/ },
  { what: 'a font size', re: /font-size:(?!\s*var\()[^;"'`{}]*\d/ },
  { what: 'a font size in `font:`', re: /\bfont:\s*[^;"'`{}]*\d+(?:px|r?em|%)/ },
  { what: 'a font family', re: /font-family:(?!\s*(?:var\(|inherit\b))/ },
  {
    what: 'a spacing value',
    re: /\b(?:margin|padding|gap|row-gap|column-gap|inset)(?:-[a-z-]+)?:\s*[^;"'`{}]*?(?<![\w-])(?:[1-9]\d*(?:\.\d+)?|0?\.\d*[1-9]\d*)(?:px|r?em|ch|vh|vw)\b/,
  },
];

/** Source text without comments, keeping line numbers. */
const blank = (m: string) => m.replace(/[^\n]/g, ' ');

export function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/^\s*\/\/.*$/gm, blank)
    .replace(/<!--[\s\S]*?-->/g, blank);
}

/** Problems for literals in `files` (paths relative to the board folder), skipping the allowlist. */
export function literalProblems(
  files: readonly { path: string; text: string }[],
  shown: (path: string) => string = (p) => p,
): LiteralProblem[] {
  const out: LiteralProblem[] = [];
  for (const f of files) {
    if (LITERAL_ALLOW.some((a) => (a.endsWith('/') ? f.path.startsWith(a) : f.path === a)))
      continue;
    const lines = stripComments(f.text).split('\n');
    lines.forEach((line, i) => {
      for (const b of BANNED)
        if (b.re.test(line))
          out.push({
            file: shown(f.path),
            message: `line ${i + 1}: ${b.what} outside the token files; use a token`,
          });
    });
    if (f.path.endsWith('.js'))
      for (const message of scriptNumberProblems(f.text))
        out.push({ file: shown(f.path), message });
  }
  return out;
}

/** Numbers a script may write anywhere: indexes, halves and doubles. */
const FREE_NUMBERS = new Set([0, 1, 2]);
const LINE_MARK = /^\s*literal-ok(?:\s*:\s*(.*?))?\s*$/;
const START_MARK = /^\s*literal-ok-start(?:\s*:\s*(.*?))?\s*$/;
const END_MARK = /^\s*literal-ok-end\s*$/;
/** After one of these, `/` starts a regex rather than dividing. */
const BEFORE_REGEX =
  /^(?:return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await|instanceof)$/;

const isWord = (c: string | undefined) => c !== undefined && /[\w$]/.test(c);

/** A number literal in a script's code, with its line (1-based). */
export interface ScriptNumber {
  line: number;
  text: string;
  value: number;
}

/**
 * Scan a script: the number literals in its code, and its line comments.
 * Skips comments, strings, the text of template literals (not their `${}`
 * expressions) and regex literals. Our own scanner, so the check needs no
 * parser: it doesn't need to understand JavaScript, only to tell code from
 * text.
 */
export function scanScript(text: string): {
  numbers: ScriptNumber[];
  comments: { line: number; text: string }[];
} {
  const numbers: ScriptNumber[] = [];
  const comments: { line: number; text: string }[] = [];
  let line = 1;
  let i = 0;
  // What came last in code: a word, a closing bracket or a number means `/` divides.
  let last = '';
  // One entry per open `${`: the depth of braces inside that expression.
  const templates: number[] = [];
  const n = text.length;
  const skipTo = (end: number) => {
    for (; i < end && i < n; i++) if (text[i] === '\n') line++;
  };
  /** Skip a template's text from `i` (just after a backtick or `}`); stops after `${` or the closing backtick. */
  const templateText = (): void => {
    while (i < n) {
      const c = text[i];
      if (c === '\\') {
        skipTo(i + 2);
        continue;
      }
      if (c === '`') {
        i++;
        last = 'str';
        return;
      }
      if (c === '$' && text[i + 1] === '{') {
        i += 2;
        templates.push(0);
        last = '(';
        return;
      }
      skipTo(i + 1);
    }
  };
  while (i < n) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      comments.push({ line, text: text.slice(i + 2, stop) });
      i = stop;
      continue;
    }
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      skipTo(end === -1 ? n : end + 2);
      continue;
    }
    if (c === "'" || c === '"') {
      i++;
      while (i < n && text[i] !== c && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1;
      i++;
      last = 'str';
      continue;
    }
    if (c === '`') {
      i++;
      templateText();
      continue;
    }
    if (c === '/') {
      const regex = last === '' || BEFORE_REGEX.test(last) || /^[^\w$)\]]$/.test(last);
      if (regex && last !== 'str' && last !== 'num') {
        i++;
        let inClass = false;
        while (i < n && text[i] !== '\n') {
          const r = text[i];
          if (r === '\\') i += 2;
          else {
            if (r === '[') inClass = true;
            else if (r === ']') inClass = false;
            else if (r === '/' && !inClass) break;
            i++;
          }
        }
        i++;
        while (isWord(text[i])) i++;
        last = 'str';
        continue;
      }
      i++;
      last = '/';
      continue;
    }
    if (c === '{' && templates.length > 0) templates[templates.length - 1]!++;
    if (c === '}' && templates.length > 0) {
      if (templates[templates.length - 1] === 0) {
        templates.pop();
        i++;
        templateText();
        continue;
      }
      templates[templates.length - 1]!--;
    }
    const startsNumber = /\d/.test(c) || (c === '.' && next !== undefined && /\d/.test(next));
    if (startsNumber && !isWord(text[i - 1])) {
      const m =
        /^(?:0[xXoObB][\da-fA-F_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/.exec(
          text.slice(i),
        )!;
      const raw = m[0];
      numbers.push({ line, text: raw, value: Number(raw.replace(/_|n$/g, '')) });
      i += raw.length;
      last = 'num';
      continue;
    }
    if (isWord(c)) {
      let j = i;
      while (isWord(text[j])) j++;
      last = text.slice(i, j);
      i = j;
      continue;
    }
    last = c;
    i++;
  }
  return { numbers, comments };
}

/** Problems for the numbers in a script's code: geometry belongs in tokens. */
export function scriptNumberProblems(text: string): string[] {
  const { numbers, comments } = scanScript(text);
  const out: string[] = [];
  const marked = new Set<number>();
  const blocks: { from: number; to: number }[] = [];
  let open: number | undefined;
  for (const c of comments) {
    const start = START_MARK.exec(c.text);
    const line = LINE_MARK.exec(c.text);
    if (start) {
      if (!start[1]) out.push(`line ${c.line}: \`literal-ok-start\` needs a reason after a colon`);
      if (open !== undefined) out.push(`line ${c.line}: \`literal-ok-start\` inside another block`);
      open = c.line;
    } else if (END_MARK.test(c.text)) {
      if (open === undefined) out.push(`line ${c.line}: \`literal-ok-end\` without a start`);
      else blocks.push({ from: open, to: c.line });
      open = undefined;
    } else if (line) {
      if (!line[1]) out.push(`line ${c.line}: \`literal-ok\` needs a reason after a colon`);
      marked.add(c.line);
    }
  }
  if (open !== undefined) out.push(`line ${open}: \`literal-ok-start\` has no \`literal-ok-end\``);
  const inBlock = (l: number) => blocks.some((b) => l > b.from && l < b.to);
  const used = new Set<number>();
  for (const num of numbers) {
    if (FREE_NUMBERS.has(num.value)) continue;
    if (marked.has(num.line)) {
      used.add(num.line);
      continue;
    }
    if (inBlock(num.line)) continue;
    out.push(
      `line ${num.line}: the number ${num.text} in a script; put geometry in a token and read it with AR.chart.px, or end the line with \`// literal-ok: <why it isn't geometry>\``,
    );
  }
  for (const l of marked)
    if (!used.has(l)) out.push(`line ${l}: \`literal-ok\` on a line with no number to allow`);
  return out;
}

/** Every .css, .js and .html file under `dir`, with paths relative to it. */
export function readSources(dir: string): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(css|js|html)$/.test(e.name))
        out.push({ path: relative(dir, p).split('\\').join('/'), text: readText(p) });
    }
  };
  walk(dir);
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}
