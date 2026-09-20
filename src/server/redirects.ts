import { statSync } from 'node:fs';
import { join } from 'node:path';
import { loadRedirects, type RedirectMap } from '../content-engine/redirects.ts';
import type { Kind } from '../content-engine/types.ts';
import { kindSegment } from './routes.ts';

/**
 * F-04：把 `content/redirects.json` 接进 SSR 请求管线。
 *
 * 装配点选择：Astro 的 node adapter（standalone）没有服务器启动 hook——入口文件由适配器
 * 生成，页面与中间件都在请求到达时才加载。因此校验发生在“第一次普通请求、渲染任何页面之前”
 * 的中间件里（见 `src/middleware.ts`），缓存按 `redirects.json` 的文件指纹失效：
 * - 指纹没变 → 命中缓存，不会每个请求重复解析；
 * - 文件被改动（含 `git pull` 后重写、运维手工修内容）→ 下一次请求重读重校验，无需重启；
 * - 配置坏掉 → 抛 `ValidationError`（含文件路径与出错键），请求返回 500，不会被静默忽略；
 *   失败结果不写缓存（下一次请求再读再失败），修好文件后下一个请求立即恢复；
 * - 没有站内详情页的 kind（help/resource）由 `loadRedirects` 这一唯一校验层在装配阶段拒绝：
 *   DEC-8 的 `{kind}/{slug}` 格式对它们合法，但这两类内容从未有过“旧详情地址”，静默丢弃
 *   会让配置看起来生效、实际永不跳转（也不会编造 `/support/{slug}` 之类不存在的路由）。
 */
export const CONTENT_DIR = 'content';

const REDIRECTS_FILE = 'redirects.json';

interface CachedRedirects {
  /** `redirects.json` 的有界文件指纹；`null` 表示文件不存在（等同一个空表）。 */
  fingerprint: string | null;
  /** 校验过的 content key 表：`{kind}/{旧slug}` → `{kind}/{新slug}`。 */
  map: RedirectMap;
  /** 由 map 推导出的旧公开路径 → 最终公开路径。 */
  table: Map<string, string>;
}

const cache = new Map<string, CachedRedirects>();

function redirectsFile(contentDir: string): string {
  return join(contentDir, REDIRECTS_FILE);
}

/**
 * 有界文件指纹：ino（换文件/原子写会变）、size、mtime、ctime。
 * 必须在读取之前取——若先读后取，就可能出现“好内容 + 坏文件指纹”的缓存对，
 * 之后坏配置反而永远命中那份陈旧的好结果。
 */
function fileFingerprint(contentDir: string): string | null {
  const stat = statSync(redirectsFile(contentDir), { throwIfNoEntry: false });
  if (stat === undefined) return null;
  return `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
}

/** 当前指纹对应的缓存条目：命中直接返回；指纹变了就重读重建，失败不写缓存。 */
function current(contentDir: string): CachedRedirects {
  const fingerprint = fileFingerprint(contentDir);
  const entry = cache.get(contentDir);
  if (entry !== undefined && entry.fingerprint === fingerprint) return entry;

  const map = loadRedirects(contentDir);
  const next: CachedRedirects = { fingerprint, map, table: buildTable(map) };
  cache.set(contentDir, next);
  return next;
}

/** 读取并校验 `{contentDir}/redirects.json`；文件未改动时命中缓存，改动后重新读取。 */
export function redirectMap(contentDir: string = CONTENT_DIR): RedirectMap {
  return current(contentDir).map;
}

/**
 * content key `{kind}/{slug}` → 站内公开路径。
 *
 * 段名由 routes.ts 的 SEGMENTS 决定（唯一的真实路由映射）。没有详情页的 kind
 * （help/resource）已在 `loadRedirects` 这一唯一校验层被拒绝，这里不会再看到 null segment；
 * `kindSegment` 的抛错只是防“校验层被绕过”的编程错误，不是第二层契约校验。
 */
function publicPath(key: string): string {
  const slash = key.indexOf('/');
  const kind = slash <= 0 ? '' : key.slice(0, slash);
  const slug = slash <= 0 ? key : key.slice(slash + 1);
  return `/${kindSegment(kind as Kind)}/${slug}`;
}

/** 推导一次旧路径 → 新路径的表；与缓存条目同生共死。 */
function buildTable(map: RedirectMap): Map<string, string> {
  const table = new Map<string, string>();
  for (const [from, to] of map) {
    table.set(publicPath(from), publicPath(to));
  }
  return table;
}

/** `/case-studies/old/` 与 `/case-studies/old` 视为同一个键；根路径 `/` 保持原样。 */
function normalizePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/**
 * 命中旧路径时返回最终目标路径；链式跳转（a→b、b→c）一次跳到终点，不产生二次跳转。
 * 只认“键”也就是旧路径：目标路径本身、`/admin`、`/api`、静态资源等一律返回 null，
 * 中间件因此不会误重定向（静态资源也不会走到中间件：它们不匹配任何路由）。
 * 旧路径末尾多一个斜杠按同一路径处理；地址都是没有尾斜杠的 `/{segment}/{slug}` 形式。
 */
export function resolveRedirect(
  pathname: string,
  contentDir: string = CONTENT_DIR,
): string | null {
  const { table } = current(contentDir);
  const from = normalizePath(pathname);
  let target = table.get(from);
  if (target === undefined) return null;
  // loadRedirects 已校验无环；这里仍用 seen 兜底，保证异常输入也不会死循环。
  const seen = new Set([from]);
  while (!seen.has(target)) {
    seen.add(target);
    const next = table.get(target);
    if (next === undefined) return target;
    target = next;
  }
  return target;
}

/** 301 的 Location：目标路径 + 原查询串（查询串为空时原样返回路径）。 */
export function redirectLocation(
  pathname: string,
  search: string,
  contentDir: string = CONTENT_DIR,
): string | null {
  const target = resolveRedirect(pathname, contentDir);
  if (target === null) return null;
  return search === '' ? target : `${target}${search}`;
}
