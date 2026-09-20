import { rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/content-engine/errors.ts';
import {
  redirectLocation,
  redirectMap,
  resolveRedirect,
} from '../../src/server/redirects.ts';
import { tempContentDir } from '../helpers.ts';

function redirects(json: string): string {
  return tempContentDir({ 'redirects.json': json });
}

function catchError(run: () => unknown): ValidationError | null {
  try {
    run();
  } catch (error) {
    return error as ValidationError;
  }
  return null;
}

describe('resolveRedirect（F-04：content key → 公开路径）', () => {
  it('三类有详情页的词条各自映射到 /molecules、/concepts、/case-studies', () => {
    const directory = redirects(
      JSON.stringify({
        'molecule/old-carb': 'molecule/new-carb',
        'concept/old-eco': 'concept/new-eco',
        'case/old-lake': 'case/new-lake',
      }),
    );

    expect(resolveRedirect('/molecules/old-carb', directory)).toBe('/molecules/new-carb');
    expect(resolveRedirect('/concepts/old-eco', directory)).toBe('/concepts/new-eco');
    expect(resolveRedirect('/case-studies/old-lake', directory)).toBe('/case-studies/new-lake');
  });

  it('命中旧地址时保留查询串', () => {
    const directory = redirects('{"molecule/old-carb": "molecule/new-carb"}');

    expect(redirectLocation('/molecules/old-carb', '?type=lipid&unit=unit-placeholder', directory)).toBe(
      '/molecules/new-carb?type=lipid&unit=unit-placeholder',
    );
    expect(redirectLocation('/molecules/old-carb', '', directory)).toBe('/molecules/new-carb');
  });

  it('链式跳转一次跳到终点，不产生二次跳转', () => {
    const directory = redirects('{"case/a": "case/b", "case/b": "case/c"}');

    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/c');
    expect(resolveRedirect('/case-studies/b', directory)).toBe('/case-studies/c');
    expect(resolveRedirect('/case-studies/c', directory)).toBeNull();
  });

  it('未知路径、目标路径本身、/admin、/api、静态资源都不受影响', () => {
    const directory = redirects('{"case/old-lake": "case/new-lake"}');

    for (const path of [
      '/case-studies/other',
      '/case-studies/new-lake',
      '/case-studies/old-lake/extra',
      '/admin',
      '/admin/api/save',
      '/api/anything',
      '/images/old-lake.png',
      '/fonts/inter.woff2',
      '/support',
      '/resources',
    ]) {
      expect(resolveRedirect(path, directory), path).toBeNull();
    }
  });

  it('缺失 redirects.json 视为空表，一切路径都不跳转', () => {
    const directory = tempContentDir({});

    expect(redirectMap(directory).size).toBe(0);
    expect(resolveRedirect('/case-studies/anything', directory)).toBeNull();
  });
});

describe('help/resource：没有站内详情页，装配阶段明确拒绝（F-04 第二批 review）', () => {
  it.each([
    ['help', '{"help/old-help": "help/new-help"}', 'help/old-help'],
    ['resource', '{"resource/old-book": "resource/new-book"}', 'resource/old-book'],
  ])('%s 的条目 → ValidationError 指明文件与键，而不是静默丢弃', (_kind, json, key) => {
    const directory = redirects(json);
    const file = join(directory, 'redirects.json');

    // 即使请求的是另一类路径，装配（读表/建表）阶段就拒绝：配置里不存在“看起来生效、实际不跳转”的条目。
    const error = catchError(() => resolveRedirect('/case-studies/anything', directory));

    expect(error).toBeInstanceOf(ValidationError);
    expect(error?.source).toBe(file);
    expect(error?.message).toContain(file);
    expect(error?.message).toContain(key);
  });

  it('混在合法条目中也整体拒绝：不允许一部分生效、一部分静默失效', () => {
    const directory = redirects(
      '{"case/old-lake": "case/new-lake", "help/old-help": "help/new-help"}',
    );

    expect(catchError(() => resolveRedirect('/case-studies/old-lake', directory))).toBeInstanceOf(
      ValidationError,
    );
  });

  it('没有这两类条目时，/support、/resources 与编造出的详情路径都不在跳转表里', () => {
    const directory = redirects('{"case/old-lake": "case/new-lake"}');

    for (const path of [
      '/support',
      '/support/',
      '/resources',
      '/help/old-help',
      '/resource/old-book',
    ]) {
      expect(resolveRedirect(path, directory), path).toBeNull();
    }
  });
});

describe('坏 redirects 配置：读取即失败，错误含文件与键（F-04）', () => {
  it.each([
    ['成环', '{"case/a": "case/b", "case/b": "case/a"}', 'case/a'],
    ['键格式错', '{"old-name": "case/new-name"}', 'old-name'],
    ['值格式错', '{"case/old-name": "new-name"}', 'case/old-name'],
    ['跨类型跳转', '{"case/old-name": "concept/new-name"}', 'case/old-name'],
    ['重复键', '{"case/a": "case/b", "case/a": "case/c"}', 'case/a'],
  ])('%s → ValidationError 指明 redirects.json 与出错键', (_label, json, key) => {
    const directory = redirects(json);
    const file = join(directory, 'redirects.json');

    const error = catchError(() => resolveRedirect('/case-studies/a', directory));

    expect(error).toBeInstanceOf(ValidationError);
    expect(error?.source).toBe(file);
    expect(error?.message).toContain(file);
    expect(error?.message).toContain(key);
  });
});

describe('缓存按 redirects.json 的文件指纹失效（F-04 第二批 review）', () => {
  it('文件未改动时命中缓存：不重复解析（同一个 Map 实例）', () => {
    const directory = redirects('{"case/a": "case/b"}');

    const first = redirectMap(directory);
    expect(redirectMap(directory)).toBe(first);
    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/b');
    expect(redirectMap(directory)).toBe(first);
  });

  it('文件被改写后下一次请求重读：新配置立即生效，无需重启进程', () => {
    const directory = redirects('{"case/a": "case/b"}');
    const first = redirectMap(directory);
    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/b');

    writeFileSync(join(directory, 'redirects.json'), '{"case/moved": "case/elsewhere"}', 'utf8');

    expect(redirectMap(directory)).not.toBe(first);
    expect(resolveRedirect('/case-studies/moved', directory)).toBe('/case-studies/elsewhere');
    expect(resolveRedirect('/case-studies/a', directory)).toBeNull();
  });

  it('等长原地重写（内容一样长，只动 mtime）同样失效重读', () => {
    const directory = redirects('{"case/a": "case/b"}');
    const file = join(directory, 'redirects.json');
    const first = redirectMap(directory);

    // 与旧内容等长：不能只靠 size 判失效。这里显式把 mtime 拨快，避免依赖文件系统时间精度。
    writeFileSync(file, '{"case/a": "case/z"}', 'utf8');
    const future = new Date(Date.now() + 2000);
    utimesSync(file, future, future);

    expect(redirectMap(directory)).not.toBe(first);
    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/z');
  });

  it('改成坏配置 → 报错且不缓存；改回合法配置后下一个请求立即恢复', () => {
    const directory = redirects('{"case/a": "case/b"}');
    const file = join(directory, 'redirects.json');
    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/b');

    writeFileSync(file, '{"case/a": "case/b", "case/b": "case/a"}', 'utf8');
    expect(catchError(() => resolveRedirect('/case-studies/a', directory))).toBeInstanceOf(
      ValidationError,
    );

    writeFileSync(file, '{"case/a": "case/b"}', 'utf8');
    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/b');
  });

  it('校验失败不被缓存：修好文件后下一次请求立即恢复', () => {
    const directory = redirects('{"case/a": "case/b", "case/b": "case/a"}');
    expect(catchError(() => resolveRedirect('/case-studies/a', directory))).toBeInstanceOf(
      ValidationError,
    );

    writeFileSync(join(directory, 'redirects.json'), '{"case/a": "case/b"}', 'utf8');

    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/b');
  });

  it('文件删除后视为空表，重新创建后又能生效', () => {
    const directory = redirects('{"case/a": "case/b"}');
    const file = join(directory, 'redirects.json');
    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/b');

    rmSync(file);
    expect(resolveRedirect('/case-studies/a', directory)).toBeNull();

    writeFileSync(file, '{"case/a": "case/b"}', 'utf8');
    expect(resolveRedirect('/case-studies/a', directory)).toBe('/case-studies/b');
  });
});

describe('旧路径尾斜杠归一化（F-04 第二批 review）', () => {
  it('/case-studies/old/ 与无斜杠行为一致（含查询串）', () => {
    const directory = redirects(
      '{"case/old-lake": "case/new-lake", "molecule/old-carb": "molecule/new-carb"}',
    );

    expect(resolveRedirect('/case-studies/old-lake/', directory)).toBe('/case-studies/new-lake');
    expect(redirectLocation('/case-studies/old-lake/', '?a=1', directory)).toBe(
      '/case-studies/new-lake?a=1',
    );
    expect(redirectLocation('/molecules/old-carb/', '', directory)).toBe('/molecules/new-carb');
  });

  it('根路径、目标路径、admin/api、静态资源的尾斜杠都不误跳转', () => {
    const directory = redirects('{"case/old-lake": "case/new-lake"}');

    for (const path of [
      '/',
      '/case-studies/new-lake/',
      '/admin/',
      '/admin/api/save/',
      '/api/anything/',
      '/images/old-lake.png/',
      '/fonts/inter.woff2/',
    ]) {
      expect(resolveRedirect(path, directory), path).toBeNull();
    }
  });

  it('尾斜杠的旧路径照样一次跳到链式终点', () => {
    const directory = redirects('{"case/a": "case/b", "case/b": "case/c"}');

    expect(resolveRedirect('/case-studies/a/', directory)).toBe('/case-studies/c');
    expect(resolveRedirect('/case-studies/b/', directory)).toBe('/case-studies/c');
  });

  it('只归一化一个尾斜杠，不扩大匹配面', () => {
    const directory = redirects('{"case/old-lake": "case/new-lake"}');

    expect(resolveRedirect('/case-studies/old-lake//', directory)).toBeNull();
    expect(resolveRedirect('/case-studies/old-lake/extra/', directory)).toBeNull();
  });
});

describe('默认装配点：仓库 content/ 目录（F-04）', () => {
  it('默认 contentDir 可读取且不抛错；管理、API、静态资源路径永不参与跳转', () => {
    expect(() => redirectMap()).not.toThrow();

    for (const path of ['/admin', '/admin/login', '/api/x', '/images/x.png', '/fonts/x.woff2']) {
      expect(resolveRedirect(path), path).toBeNull();
    }
  });
});
