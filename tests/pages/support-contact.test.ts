import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it } from 'vitest';
import { contactEmail } from '../../src/server/config.ts';
import SupportPage from '../../src/pages/support.astro';

const original = process.env.CONTACT_EMAIL;

afterEach(() => {
  if (original === undefined) delete process.env.CONTACT_EMAIL;
  else process.env.CONTACT_EMAIL = original;
});

async function renderSupport(): Promise<string> {
  const container = await AstroContainer.create();
  return container.renderToString(SupportPage, {
    request: new Request('http://localhost/support'),
    partial: false,
  });
}

describe('F-19：Support 联系邮箱来自运行时配置（真实 Astro 渲染）', () => {
  it('CONTACT_EMAIL 已配置：渲染真实 mailto，不再出现 example.com 占位地址', async () => {
    process.env.CONTACT_EMAIL = 'bio@school.org';

    const html = await renderSupport();

    expect(html).toContain('mailto:bio@school.org');
    expect(html).toContain('bio@school.org');
    expect(html).not.toContain('example.com');
  });

  it('CONTACT_EMAIL 缺失：显示未配置提示，不生成假的 mailto', async () => {
    delete process.env.CONTACT_EMAIL;

    const html = await renderSupport();

    expect(html).toContain('No contact address is configured yet.');
    expect(html).toContain('CONTACT_EMAIL');
    expect(html).not.toContain('mailto:');
    expect(html).not.toContain('example.com');
  });

  it('contactEmail：空白值按未配置处理，已配置值去掉首尾空白', () => {
    process.env.CONTACT_EMAIL = '   ';
    expect(contactEmail()).toBeNull();

    process.env.CONTACT_EMAIL = '  bio@school.org  ';
    expect(contactEmail()).toBe('bio@school.org');
  });
});
