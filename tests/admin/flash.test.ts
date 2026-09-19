import { describe, expect, it } from 'vitest';
import { putFlash, takeFlash } from '../../src/admin/flash.ts';
import type { SaveFailure } from '../../src/admin/saveSubmit.ts';

const failure = (marker: string): SaveFailure => ({
  errors: { title: marker },
  values: { title: marker },
  blocks: { Definition: marker },
  currentImage: null,
});

describe('flash', () => {
  it('放进去再取回来，内容一致', () => {
    const token = putFlash(failure('a'));
    expect(takeFlash(token)).toEqual(failure('a'));
  });

  it('一次性：同一個 token 取第二次得到 null', () => {
    const token = putFlash(failure('b'));
    expect(takeFlash(token)).not.toBeNull();
    expect(takeFlash(token)).toBeNull();
  });

  it('未知 token 与空 token 都得到 null，不抛异常', () => {
    expect(takeFlash('does-not-exist')).toBeNull();
    expect(takeFlash(null)).toBeNull();
    expect(takeFlash('')).toBeNull();
  });

  it('每次放入的 token 不同（不会互相覆盖）', () => {
    const first = putFlash(failure('c'));
    const second = putFlash(failure('d'));
    expect(first).not.toBe(second);
    expect(takeFlash(first)).toEqual(failure('c'));
    expect(takeFlash(second)).toEqual(failure('d'));
  });

  it('容量封顶：塞超过上限后最早的一条被淘汰，且不会无限增长', () => {
    const tokens = Array.from({ length: 60 }, (_, index) => putFlash(failure(`e${index}`)));
    expect(takeFlash(tokens[0] ?? '')).toBeNull();
    expect(takeFlash(tokens[59] ?? '')).toEqual(failure('e59'));
  });
});
