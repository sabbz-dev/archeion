import { describe, expect, it } from 'vitest';
import { lineDiff } from './line-diff.ts';

describe('lineDiff (ADR 0012, amended 2026-12-16: a line diff in place of both texts)', () => {
  it('is empty for the same text', () => {
    expect(lineDiff('a\nb', 'a\nb')).toBe('');
    expect(lineDiff('', '')).toBe('');
  });

  it('gives each run of changed lines a hunk, with no context and no file header', () => {
    expect(lineDiff('a\nb\nc\nd\ne', 'a\nB\nc\nd\nE\nf')).toBe(
      ['@@ -2 +2 @@', '-b', '+B', '@@ -5 +5,2 @@', '-e', '+E', '+f'].join('\n'),
    );
  });

  it('names the line before an empty side, as a unified diff does', () => {
    expect(lineDiff('a\nb\nc', 'a\nc')).toBe('@@ -2 +1,0 @@\n-b');
    expect(lineDiff('a\nc', 'a\nb\nc')).toBe('@@ -1,0 +2 @@\n+b');
    expect(lineDiff('', 'x\ny')).toBe('@@ -0,0 +1,2 @@\n+x\n+y');
  });

  it('keeps the lines both sides share between two changes', () => {
    const before = ['x', 'keep 1', 'keep 2', 'y'].join('\n');
    const after = ['keep 1', 'new', 'keep 2'].join('\n');
    expect(lineDiff(before, after)).toBe(
      ['@@ -1 +0,0 @@', '-x', '@@ -2,0 +2 @@', '+new', '@@ -4 +3,0 @@', '-y'].join('\n'),
    );
  });

  it('reads CRLF line ends as LF', () => {
    expect(lineDiff('a\r\nb', 'a\nb')).toBe('');
  });
});
