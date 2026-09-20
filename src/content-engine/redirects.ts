import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { fail } from './errors.ts';
import { KINDS, type Kind } from './types.ts';

export type RedirectMap = Map<string, string>;

const KEY_PATTERN = /^([a-z]+)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/**
 * 哪些 kind 有 `/{segment}/{slug}` 形式的站内详情页。刻意写全映射（不用 if 链）：
 * 将来新增 kind 时这里编译报错，迫使作者先决定“这类内容能不能有跳转”。
 *
 * help 内联渲染于 `/support`、resource 指向外部 url（见 `src/server/routes.ts` 的 SEGMENTS），
 * 两者从来没有 `{kind}/{slug}` 形式的旧地址。DEC-8 的键格式对它们合法，静默接受会让配置
 * 看起来生效、实际永不跳转（也不会编造 `/support/{slug}` 之类不存在的路由）。
 * 这条契约只在这里校验一次；`src/server/redirects.ts` 只负责把合法 key 映射成公开路径。
 */
const HAS_DETAIL_PAGE: Record<Kind, boolean> = {
  case: true,
  molecule: true,
  concept: true,
  help: false,
  resource: false,
};

/**
 * 读取 `{contentDir}/redirects.json`：文件不存在返回 null（视为空表）；
 * 其余 IO 失败（权限不足、路径是目录、读之前被删……）一律 fail closed 成 ValidationError，
 * 不能把“读不到”悄悄当成“没有配置”。
 */
function readRedirectsFile(path: string): string | null {
  try {
    if (statSync(path, { throwIfNoEntry: false }) === undefined) return null;
    return readFileSync(path, 'utf8');
  } catch (error) {
    fail('redirects', `读取失败：${(error as Error).message}`, path);
  }
}

export function loadRedirects(contentDir: string): RedirectMap {
  const path = join(contentDir, 'redirects.json');
  const raw = readRedirectsFile(path);
  if (raw === null) return new Map();

  let parsed: unknown;
  try {
    parsed = parseYaml(raw, { uniqueKeys: true });
  } catch (error) {
    fail('redirects', `解析失败：${(error as Error).message}`, path);
  }

  // 空文件、只有空白/注释的文件、字面 null 都解析成 null。合法的空表必须显式写成 {}：
  // “什么都没写”更可能是误删内容或写入中断，静默当成空表会让全部旧链接悄悄失效。
  if (parsed === null || parsed === undefined) {
    fail(
      'redirects',
      raw.trim() === ''
        ? '文件为空：合法空表必须写成 {}'
        : '内容为 null：必须是一个对象（{ "{kind}/{旧slug}": "{kind}/{新slug}" }）',
      path,
    );
  }
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail('redirects', '必须是一个对象（{ "{kind}/{旧slug}": "{kind}/{新slug}" }）', path);
  }

  const map: RedirectMap = new Map();
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const from = KEY_PATTERN.exec(key);
    if (from === null) {
      fail('redirects', `键 "${key}" 必须是 {kind}/{slug} 形式`, path);
    }
    if (typeof value !== 'string') {
      fail('redirects', `键 "${key}" 的值必须是字符串`, path);
    }
    const to = KEY_PATTERN.exec(value);
    if (to === null) {
      fail('redirects', `键 "${key}" 的值 "${value}" 必须是 {kind}/{slug} 形式`, path);
    }
    if (from[1] !== to[1]) {
      fail('redirects', `不允许跨类型跳转："${key}" → "${value}"`, path);
    }
    const kind = from[1] ?? '';
    if (!(KINDS as readonly string[]).includes(kind)) {
      fail('redirects', `键 "${key}" 的类型段不是合法 kind`, path);
    }
    if (!HAS_DETAIL_PAGE[kind as Kind]) {
      fail(
        'redirects',
        `键 "${key}" 的类型 "${kind}" 没有站内详情页（help 内联渲染于 /support，resource 指向外部 url），无法生成 301；请删除该条目`,
        path,
      );
    }
    if (from[2] === to[2]) {
      fail('redirects', `键 "${key}" 指向自身`, path);
    }
    map.set(key, value);
  }

  for (const start of map.keys()) {
    const seen = new Set<string>([start]);
    let current = map.get(start);
    while (current !== undefined) {
      if (seen.has(current)) {
        fail('redirects', `跳转成环：${[...seen, current].join(' → ')}`, path);
      }
      seen.add(current);
      current = map.get(current);
    }
  }

  return map;
}
