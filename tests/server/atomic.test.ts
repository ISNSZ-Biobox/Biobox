import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { writeFileAtomic } from '../../src/server/atomic.ts';

// writeSync / fsyncSync / openSync / renameSync / rmSync 失败无法用真实 fs 稳定触发，
// 用一次性 mock 观测清理路径（模式同 tests/server/git.test.ts）。
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    closeSync: vi.fn(actual.closeSync),
    fsyncSync: vi.fn(actual.fsyncSync),
    openSync: vi.fn(actual.openSync),
    renameSync: vi.fn(actual.renameSync),
    rmSync: vi.fn(actual.rmSync),
    writeSync: vi.fn(actual.writeSync),
  };
});

function makeDir(): string {
  return mkdtempSync(join(tmpdir(), 'biobox-atomic-'));
}

describe('writeFileAtomic', () => {
  it('目标是非空目录（rename 失败）→ 抛错且不残留 .tmp', () => {
    const dir = makeDir();
    const target = join(dir, 'target.md');
    mkdirSync(target);
    writeFileSync(join(target, 'inner.txt'), 'inner\n', 'utf8');

    expect(() => writeFileAtomic(target, 'hello')).toThrow();
    expect(existsSync(`${target}.tmp`)).toBe(false);
  });

  it('fsync 在 rename 之前调用', () => {
    const dir = makeDir();
    const target = join(dir, 'a.md');

    vi.mocked(fsyncSync).mockClear();
    vi.mocked(renameSync).mockClear();

    writeFileAtomic(target, 'ordered');

    expect(vi.mocked(fsyncSync)).toHaveBeenCalled();
    expect(vi.mocked(renameSync)).toHaveBeenCalled();
    const fsyncOrder = vi.mocked(fsyncSync).mock.invocationCallOrder[0] ?? -1;
    const renameOrder = vi.mocked(renameSync).mock.invocationCallOrder[0] ?? -1;
    expect(fsyncOrder).toBeGreaterThanOrEqual(0);
    expect(renameOrder).toBeGreaterThanOrEqual(0);
    expect(fsyncOrder).toBeLessThan(renameOrder);
    expect(readFileSync(target, 'utf8')).toBe('ordered');
    expect(existsSync(`${target}.tmp`)).toBe(false);
  });

  it('string 与 Uint8Array 字节精确且无残留', () => {
    const dir = makeDir();

    const stringTarget = join(dir, 's.md');
    const text = 'hello 世界\nline2\n';
    writeFileAtomic(stringTarget, text);
    expect(readFileSync(stringTarget, 'utf8')).toBe(text);
    expect(existsSync(`${stringTarget}.tmp`)).toBe(false);

    const bytesTarget = join(dir, 'b.bin');
    const bytes = new Uint8Array([0, 1, 2, 255, 254, 13, 10]);
    writeFileAtomic(bytesTarget, bytes);
    expect([...readFileSync(bytesTarget)]).toEqual([...bytes]);
    expect(existsSync(`${bytesTarget}.tmp`)).toBe(false);
  });

  it('writeSync 失败一次 → 抛原始错误，.tmp 被清理且目标不变', () => {
    const dir = makeDir();
    const target = join(dir, 'w.md');
    writeFileSync(target, 'original\n', 'utf8');

    vi.mocked(closeSync).mockClear();
    vi.mocked(openSync).mockClear();
    vi.mocked(writeSync).mockImplementationOnce(() => {
      throw new Error('shim: writeSync failed');
    });

    expect(() => writeFileAtomic(target, 'hello')).toThrow(/writeSync failed/);

    // openSync('w') 已创建/截断 .tmp；清理被删掉时它会残留，所以此断言钉住 catch 里的清理。
    expect(existsSync(`${target}.tmp`)).toBe(false);
    // 失败发生在 rename 之前：目标内容必须保持原样。
    expect(readFileSync(target, 'utf8')).toBe('original\n');
    // fd 清理同样要钉住：closeQuietly 必须关掉 openSync 返回的那个 fd。
    const fd = vi.mocked(openSync).mock.results.at(-1)?.value;
    expect(fd).toBeTypeOf('number');
    expect(vi.mocked(closeSync)).toHaveBeenCalledWith(fd);
  });

  it('fsyncSync 失败一次 → 抛原始错误，.tmp 被清理且目标不变', () => {
    const dir = makeDir();
    const target = join(dir, 'f.md');
    writeFileSync(target, 'original\n', 'utf8');

    vi.mocked(closeSync).mockClear();
    vi.mocked(openSync).mockClear();
    vi.mocked(fsyncSync).mockImplementationOnce(() => {
      throw new Error('shim: fsyncSync failed');
    });

    expect(() => writeFileAtomic(target, 'hello')).toThrow(/fsyncSync failed/);

    expect(existsSync(`${target}.tmp`)).toBe(false);
    expect(readFileSync(target, 'utf8')).toBe('original\n');
    const fd = vi.mocked(openSync).mock.results.at(-1)?.value;
    expect(fd).toBeTypeOf('number');
    expect(vi.mocked(closeSync)).toHaveBeenCalledWith(fd);
  });

  it('openSync 失败一次 → 抛原始错误，目标不变（当前实现会顺手删掉既有 .tmp）', () => {
    const dir = makeDir();
    const target = join(dir, 'o.md');
    writeFileSync(target, 'original\n', 'utf8');

    // 预置一个陈旧 .tmp：当前实现不区分「本次创建」与「他人遗留」，openSync 失败后
    // catch 仍会 best-effort 删掉它。这里如实断言当前行为，不修改产品实现。
    const staleTmp = `${target}.tmp`;
    writeFileSync(staleTmp, 'stale\n', 'utf8');

    vi.mocked(openSync).mockImplementationOnce(() => {
      throw new Error('shim: openSync failed');
    });

    expect(() => writeFileAtomic(target, 'hello')).toThrow(/openSync failed/);

    expect(readFileSync(target, 'utf8')).toBe('original\n');
    expect(existsSync(staleTmp)).toBe(false);
  });

  it('rename 失败且清理也失败 → 仍抛 rename 原始错误', () => {
    const dir = makeDir();
    const target = join(dir, 'c.md');

    const mockedRename = vi.mocked(renameSync);
    const mockedRm = vi.mocked(rmSync);
    const realRename = mockedRename.getMockImplementation();
    const realRm = mockedRm.getMockImplementation();
    mockedRename.mockImplementationOnce(() => {
      throw new Error('shim: renameSync failed');
    });
    mockedRm.mockImplementationOnce(() => {
      throw new Error('shim: rmSync failed');
    });
    // 只清调用记录、保留上面的 once 实现：让下面的断言只反映这次调用的清理尝试。
    mockedRm.mockClear();

    try {
      expect(() => writeFileAtomic(target, 'x')).toThrow(/renameSync failed/);
      // 清理确实被尝试过：rmSync 收到 .tmp 路径与 { force: true }，失败只是模拟的次生错误。
      expect(mockedRm).toHaveBeenCalledWith(`${target}.tmp`, { force: true });
      // 清理失败时 tmp 残留，但上报的必须是 rename 的原始错误，而不是清理错误。
      expect(existsSync(`${target}.tmp`)).toBe(true);
    } finally {
      mockedRename.mockReset();
      mockedRm.mockReset();
      if (realRename) mockedRename.mockImplementation(realRename);
      if (realRm) mockedRm.mockImplementation(realRm);
      rmSync(`${target}.tmp`, { force: true });
    }
  });
});
