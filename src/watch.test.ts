import { mkdirSync, mkdtempSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { watchDir, watchFailure } from './watch.ts';

const errno = (code: string) => Object.assign(new Error(`${code}: test`), { code });
const folder = () => mkdtempSync(join(tmpdir(), 'archeion-watch-'));

/** Resolves once `fn` has been called, or rejects after `ms`. */
function calledWithin(fn: ReturnType<typeof vi.fn>, ms: number): Promise<void> {
  return vi.waitFor(() => expect(fn).toHaveBeenCalled(), { timeout: ms, interval: 10 });
}

describe('watchFailure', () => {
  it('says how to raise the inotify limit on ENOSPC', () => {
    const m = watchFailure('/repo/.archeion', errno('ENOSPC'));
    expect(m).toContain("can't watch /repo/.archeion");
    expect(m).toContain('ENOSPC');
    expect(m).toContain('sudo sysctl fs.inotify.max_user_watches=524288');
    expect(m).toContain('every 1 s instead');
  });

  it('says how to raise the open-file limit on EMFILE', () => {
    expect(watchFailure('/d', errno('EMFILE'))).toContain('ulimit -n');
  });

  it('passes any other error on', () => {
    expect(watchFailure('/d', new Error('boom'))).toContain('boom');
  });
});

describe('watchDir', () => {
  it('falls back to checking the folder when the watcher fails to start', async () => {
    const dir = folder();
    const warn = vi.fn();
    const onChange = vi.fn();
    const w = watchDir(dir, onChange, {
      watchFn: () => {
        throw errno('ENOSPC');
      },
      warn,
      pollMs: 20,
    });
    try {
      expect(w.mode).toBe('poll');
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0]![0]).toContain('max_user_watches');
      writeFileSync(join(dir, 'rule.json'), '{}');
      await calledWithin(onChange, 2000);
    } finally {
      w.close();
    }
  });

  it('falls back when the watcher fails later', async () => {
    const dir = folder();
    const warn = vi.fn();
    const onChange = vi.fn();
    // A real watcher that is made to fail, as a broken inotify watch does.
    const real = watch(dir);
    const close = vi.spyOn(real, 'close');
    const w = watchDir(dir, onChange, { watchFn: () => real, warn, pollMs: 20 });
    try {
      expect(w.mode).toBe('watch');
      real.emit('error', errno('EMFILE'));
      expect(close).toHaveBeenCalled();
      expect(w.mode).toBe('poll');
      expect(warn.mock.calls[0]![0]).toContain('EMFILE');
      writeFileSync(join(dir, 'adr.md'), '# x');
      await calledWithin(onChange, 2000);
    } finally {
      w.close();
    }
  });

  it('ignores skipped paths while checking', async () => {
    const dir = folder();
    mkdirSync(join(dir, 'web'));
    const onChange = vi.fn();
    const w = watchDir(dir, onChange, {
      watchFn: () => {
        throw errno('ENOSPC');
      },
      warn: () => {},
      pollMs: 20,
      skip: (rel) => /^web(?:[\\/]|$)/.test(rel),
    });
    try {
      writeFileSync(join(dir, 'web', 'index.html'), 'built');
      await new Promise((r) => setTimeout(r, 120));
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      w.close();
    }
  });

  it("doesn't watch or warn about a folder that doesn't exist", () => {
    const warn = vi.fn();
    const w = watchDir(join(folder(), 'missing'), () => {}, { warn });
    expect(w.mode).toBe('none');
    expect(warn).not.toHaveBeenCalled();
    w.close();
  });
});
