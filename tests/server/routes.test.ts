import { describe, expect, it } from 'vitest';
import type { Entry, Kind } from '../../src/content-engine/types.ts';
import { entryHref, kindSegment } from '../../src/server/routes.ts';

function entry(kind: Kind, extra: Partial<Entry> = {}): Entry {
  return { kind, slug: 'sample-term', url: null, ...extra } as Entry;
}

describe('公开链接策略', () => {
  it('有详情页的三类各自指向自己的路由', () => {
    expect(entryHref(entry('case'))).toBe('/case-studies/sample-term');
    expect(entryHref(entry('molecule'))).toBe('/molecules/sample-term');
    expect(entryHref(entry('concept'))).toBe('/concepts/sample-term');
  });

  it('resource 指向它自己的外部 url，而不是站内详情页', () => {
    expect(entryHref(entry('resource', { url: 'https://example.com/book' }))).toBe(
      'https://example.com/book',
    );
  });

  it('help 指向内联渲染它的 /support，而不是被兜底成 concepts', () => {
    expect(entryHref(entry('help'))).toBe('/support');
  });

  it('kindSegment 对没有详情页的 kind 直接报错，不静默兜底', () => {
    expect(() => kindSegment('resource')).toThrow(/没有站内详情页/);
    expect(() => kindSegment('help')).toThrow(/没有站内详情页/);
  });
});
