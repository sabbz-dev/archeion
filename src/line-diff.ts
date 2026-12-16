// A line diff with no context, for the work list of `triage --json --changed` (ADR 0012,
// amended 2026-12-16: a line diff in place of both texts). Each hunk is a unified-diff
// header, `@@ -<start>[,<count>] +<start>[,<count>] @@`, then the lines taken out (`-`)
// and the lines put in (`+`). There are no file header lines.

/** Past this many cells the middle of the two texts is compared as one block. */
const MAX_CELLS = 4_000_000;

const linesOf = (text: string): string[] => (text === '' ? [] : text.split(/\r?\n/));

/** `<start>` for one line, `<start>,<count>` otherwise; an empty side names the line before it. */
const range = (start: number, count: number): string =>
  count === 1 ? `${start + 1}` : `${count === 0 ? start : start + 1},${count}`;

/**
 * The pairs of equal lines of a longest common subsequence of `a[from..toA)` and
 * `b[from..toB)`, in order; none when the block is too large to compare.
 */
function matches(a: string[], b: string[], from: number, toA: number, toB: number): number[][] {
  const n = toA - from;
  const m = toB - from;
  if (n === 0 || m === 0 || n * m > MAX_CELLS) return [];
  // Lengths of the common subsequences of the suffixes, row by row.
  const w = m + 1;
  const len = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      len[i * w + j] =
        a[from + i] === b[from + j]
          ? len[(i + 1) * w + j + 1]! + 1
          : Math.max(len[(i + 1) * w + j]!, len[i * w + j + 1]!);
  const out: number[][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[from + i] === b[from + j]) {
      out.push([from + i, from + j]);
      i++;
      j++;
    } else if (len[(i + 1) * w + j]! >= len[i * w + j + 1]!) i++;
    else j++;
  }
  return out;
}

/** The line diff from `before` to `after`, with no context; empty when they are the same. */
export function lineDiff(before: string, after: string): string {
  const a = linesOf(before);
  const b = linesOf(after);
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  let toA = a.length;
  let toB = b.length;
  while (toA > from && toB > from && a[toA - 1] === b[toB - 1]) {
    toA--;
    toB--;
  }
  const out: string[] = [];
  let i = from;
  let j = from;
  // Each run of lines between two equal lines is one hunk.
  for (const [x, y] of [...matches(a, b, from, toA, toB), [toA, toB]]) {
    if (x! > i || y! > j) {
      out.push(`@@ -${range(i, x! - i)} +${range(j, y! - j)} @@`);
      for (let k = i; k < x!; k++) out.push(`-${a[k]!}`);
      for (let k = j; k < y!; k++) out.push(`+${b[k]!}`);
    }
    i = x! + 1;
    j = y! + 1;
  }
  return out.join('\n');
}
