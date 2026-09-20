import type { APIContext, MiddlewareHandler } from 'astro';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ValidationError } from '../../src/content-engine/errors.ts';

// 只隔离“路径映射”这一层：映射本身（含 content key → URL、查询串、排除项）在
// tests/server/redirects.test.ts 里用真实临时 content 目录验证。这里验证中间件接线本身。
const mocks = vi.hoisted(() => ({ redirectLocation: vi.fn() }));

vi.mock('../../src/server/redirects.ts', () => ({
  redirectLocation: mocks.redirectLocation,
}));

import { onRequest } from '../../src/middleware.ts';

function fakeContext(url: string, method: string): APIContext {
  return {
    request: new Request(url, { method }),
    url: new URL(url),
    redirect: (path: string, status = 302) =>
      new Response(null, { status, headers: { location: path } }),
  } as unknown as APIContext;
}

async function call(
  url: string,
  method = 'GET',
): Promise<{ response: Response; next: ReturnType<typeof vi.fn> }> {
  const next = vi.fn(() => Promise.resolve(new Response('from-route', { status: 200 })));
  const handler = onRequest as MiddlewareHandler;
  const response = (await handler(fakeContext(url, method), next)) as Response;
  return { response, next };
}

beforeEach(() => {
  mocks.redirectLocation.mockReset();
});

describe('middleware：旧路径 301（F-04）', () => {
  it('命中旧路径 → 301 + Location，且不再进入路由', async () => {
    mocks.redirectLocation.mockReturnValue('/case-studies/new-lake?x=1');

    const { response, next } = await call('http://localhost/case-studies/old-lake?x=1');

    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/case-studies/new-lake?x=1');
    expect(mocks.redirectLocation).toHaveBeenCalledWith('/case-studies/old-lake', '?x=1');
    expect(next).not.toHaveBeenCalled();
  });

  it('HEAD 同样 301', async () => {
    mocks.redirectLocation.mockReturnValue('/molecules/new-carb');

    const { response } = await call('http://localhost/molecules/old-carb', 'HEAD');

    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/molecules/new-carb');
  });

  it('带尾斜杠的旧路径原样交给解析层（归一化只在 src/server/redirects.ts 一处）', async () => {
    mocks.redirectLocation.mockReturnValue('/case-studies/new-lake');

    const { response, next } = await call('http://localhost/case-studies/old-lake/', 'GET');

    expect(mocks.redirectLocation).toHaveBeenCalledWith('/case-studies/old-lake/', '');
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/case-studies/new-lake');
    expect(next).not.toHaveBeenCalled();
  });

  it('未知路径 → 交给路由，响应不受影响', async () => {
    mocks.redirectLocation.mockReturnValue(null);

    const { response, next } = await call('http://localhost/molecules/live-slug');

    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('from-route');
  });

  it('POST 即使命中也不跳转（安全方法才做 301）', async () => {
    const { response, next } = await call('http://localhost/case-studies/old-lake', 'POST');

    expect(mocks.redirectLocation).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
  });

  it('校验失败不被吞掉：错误原样抛出（请求 500，含文件与键）', async () => {
    const error = new ValidationError(
      'redirects',
      '跳转成环：case/a → case/b → case/a',
      '/srv/biobox/content/redirects.json',
    );
    mocks.redirectLocation.mockImplementation(() => {
      throw error;
    });

    await expect(call('http://localhost/case-studies/a')).rejects.toThrowError(ValidationError);
    await expect(call('http://localhost/case-studies/a')).rejects.toThrow(
      /\/srv\/biobox\/content\/redirects\.json.*case\/a/,
    );
  });
});
