import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { fail } from './errors.ts';
import { KINDS } from './types.ts';

export type RedirectMap = Map<string, string>;

const KEY_PATTERN = /^([a-z]+)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;

export function loadRedirects(contentDir: string): RedirectMap {
  const path = join(contentDir, 'redirects.json');
  if (!existsSync(path)) return new Map();

  const raw = readFileSync(path, 'utf8');
  let parsed: unknown;
  try {
    parsed = parseYaml(raw, { uniqueKeys: true });
  } catch (error) {
    fail('redirects', `解析失败：${(error as Error).message}`, path);
  }

  if (parsed === null || parsed === undefined) return new Map();
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail('redirects', 'redirects.json 必须是一个对象', path);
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
    if (!(KINDS as readonly string[]).includes(from[1] ?? '')) {
      fail('redirects', `键 "${key}" 的类型段不是合法 kind`, path);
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
