import { describe, expect, it } from 'vitest';
import { loadRedirects } from '../../src/content-engine/redirects.ts';
import { ValidationError } from '../../src/content-engine/errors.ts';
import { tempContentDir } from '../helpers.ts';

function load(json: string): () => unknown {
  const directory = tempContentDir({ 'redirects.json': json });
  return () => loadRedirects(directory);
}

describe('loadRedirects（DEC-8）', () => {
  it('缺失文件视为空表', () => {
    const directory = tempContentDir({});
    expect(loadRedirects(directory).size).toBe(0);
  });

  it('合法跳转可读取', () => {
    const map = load('{"case/old-name": "case/new-name"}')() as Map<string, string>;
    expect(map.get('case/old-name')).toBe('case/new-name');
  });

  it.each([
    ['键格式错', '{"old-name": "case/new-name"}'],
    ['值格式错', '{"case/old-name": "new-name"}'],
    ['跨类型跳转', '{"case/old-name": "concept/new-name"}'],
    ['指向自身', '{"case/same": "case/same"}'],
    ['成环', '{"case/a": "case/b", "case/b": "case/a"}'],
    ['重复键', '{"case/a": "case/b", "case/a": "case/c"}'],
    ['kind 非法', '{"widgets/a": "widgets/b"}'],
  ])('%s → 抛出 ValidationError', (_name, json) => {
    expect(load(json)).toThrowError(ValidationError);
  });
});
