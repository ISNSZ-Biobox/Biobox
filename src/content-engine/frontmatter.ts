import { parse as parseYaml } from 'yaml';
import { fail } from './errors.ts';
import { BODY_BLOCKS, type Kind } from './types.ts';

export interface SplitFile {
  frontmatter: Record<string, unknown>;
  body: string;
}

const FENCE = '---';

export function splitEntryFile(raw: string, source: string): SplitFile {
  const text = raw.replace(/^\uFEFF/, '');
  const lines = text.split('\n');

  if (lines[0]?.trim() !== FENCE) {
    fail('frontmatter', '文件必须以 --- 开头', source);
  }

  const closingIndex = lines.findIndex((line, index) => index > 0 && line.trim() === FENCE);
  if (closingIndex === -1) {
    fail('frontmatter', 'frontmatter 缺少结束的 --- ', source);
  }

  const yamlText = lines.slice(1, closingIndex).join('\n');
  const body = lines.slice(closingIndex + 1).join('\n');

  let parsed: unknown;
  try {
    parsed = parseYaml(yamlText);
  } catch (error) {
    fail('frontmatter', `YAML 解析失败：${(error as Error).message}`, source);
  }

  if (parsed === null || parsed === undefined) {
    fail('frontmatter', 'frontmatter 不能为空', source);
  }
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail('frontmatter', 'frontmatter 必须是键值对', source);
  }

  return { frontmatter: parsed as Record<string, unknown>, body };
}

export function parseBodyBlocks(body: string, kind: Kind, source: string): Record<string, string> {
  const expected = BODY_BLOCKS[kind];
  const blocks: Record<string, string> = {};
  const order: string[] = [];

  let current: string | null = null;
  let buffer: string[] = [];
  let preamble: string[] = [];

  const flush = (): void => {
    if (current === null) return;
    blocks[current] = buffer.join('\n').trim();
    buffer = [];
  };

  for (const line of body.split('\n')) {
    const match = /^##\s+(.+?)\s*$/.exec(line);
    if (match !== null) {
      if (current === null) preamble.push(...buffer);
      flush();
      current = match[1] ?? '';
      order.push(current);
      continue;
    }
    buffer.push(line);
  }
  flush();

  if (preamble.some((line) => line.trim() !== '')) {
    fail('body', '第一个正文块前不得出现非空文字', source);
  }

  const stray = body
    .split('\n')
    .filter((line) => line.trim() !== '')
    .length;
  if (expected.length === 0) {
    if (stray > 0) {
      fail('body', '该类型不允许有正文块，正文必须为空', source);
    }
    return {};
  }

  if (order.join('|') !== expected.join('|')) {
    fail(
      'body',
      `正文块必须严格为 ${expected.map((name) => `## ${name}`).join(' → ')}，实际为 ${
        order.length === 0 ? '（无）' : order.map((name) => `## ${name}`).join(' → ')
      }`,
      source,
    );
  }

  for (const name of expected) {
    if ((blocks[name] ?? '').trim() === '') {
      fail('body', `正文块 ## ${name} 不能为空`, source);
    }
  }

  return blocks;
}
