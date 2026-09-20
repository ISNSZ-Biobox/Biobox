import type { Entry, Kind } from '../content-engine/types.ts';

// 每种 kind 的落点都显式声明。刻意写成完整映射，不用 if-链兜底：
// 将来新增 kind 时这里会编译报错，而不是静默把用户送到一个不存在的页面。
// null = 该类内容在本站没有详情页（help 内联渲染于 /support，resource 指向外部 url）。
const SEGMENTS: Record<Kind, string | null> = {
  case: 'case-studies',
  molecule: 'molecules',
  concept: 'concepts',
  help: null,
  resource: null,
};

export function kindSegmentOrNull(kind: Kind): string | null {
  return SEGMENTS[kind];
}

export function kindSegment(kind: Kind): string {
  const segment = kindSegmentOrNull(kind);
  if (segment === null) {
    throw new Error(`${kind} 没有站内详情页，请改用 entryHref()`);
  }
  return segment;
}

const HREFS: Record<Kind, (entry: Entry) => string> = {
  case: (entry) => `/case-studies/${entry.slug}`,
  molecule: (entry) => `/molecules/${entry.slug}`,
  concept: (entry) => `/concepts/${entry.slug}`,
  help: () => '/support',
  resource: (entry) => entry.url ?? '/resources',
};

export function entryHref(entry: Entry): string {
  return HREFS[entry.kind](entry);
}
