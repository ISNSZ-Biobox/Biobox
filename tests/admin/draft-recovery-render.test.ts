import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import DraftRecovery from '../../src/components/admin/DraftRecovery.astro';

interface DraftRecoveryProps {
  title?: string;
  slug?: string;
  errors?: Record<string, string>;
  values?: Record<string, unknown>;
  blocks?: Record<string, string>;
}

async function renderDraft(props: DraftRecoveryProps = {}): Promise<string> {
  const container = await AstroContainer.create();
  return container.renderToString(DraftRecovery, {
    props: {
      title: props.title ?? '',
      slug: props.slug ?? 'ghost-entry',
      errors: props.errors ?? {},
      values: props.values ?? {},
      blocks: props.blocks ?? {},
    },
  });
}

describe('DraftRecovery：entry_not_found 失败路径不丢用户输入', () => {
  it('errors.form 与字段级错误都出现在 HTML 里', async () => {
    const html = await renderDraft({
      title: 'Mitochondrion',
      slug: 'mitochondrion',
      errors: {
        form: 'That entry no longer exists. Nothing was saved.',
        title: 'Title is required.',
      },
      values: { title: 'Mitochondrion', slug: 'mitochondrion' },
    });

    expect(html).toContain('That entry no longer exists. Nothing was saved.');
    expect(html).toContain('Title is required.');
  });

  it('没进 values 的字段错误也不会被吞掉', async () => {
    const html = await renderDraft({
      errors: { units: 'Units is required.', body: 'Body could not be accepted.' },
      values: { title: 'Mitochondrion' },
      blocks: { Definition: 'kept' },
    });

    expect(html).toContain('Units is required.');
    expect(html).toContain('Body could not be accepted.');
  });

  it('values 里的 title、数组、sources、exampleQ 都出现在 HTML 里', async () => {
    const html = await renderDraft({
      title: 'Mitochondrion',
      slug: 'mitochondrion',
      values: {
        title: 'Mitochondrion',
        units: ['Unit 1', 'Unit 2'],
        sources: [{ label: 'IB Guide', url: 'https://example.com/guide' }, { label: 'Textbook' }],
        exampleQ: { question: 'What is a mitochondrion?', answer: 'The powerhouse of the cell.' },
      },
    });

    expect(html).toContain('Mitochondrion');
    expect(html).toContain('Unit 1');
    expect(html).toContain('Unit 2');
    expect(html).toContain('IB Guide | https://example.com/guide');
    expect(html).toContain('Textbook');
    expect(html).toContain('What is a mitochondrion?');
    expect(html).toContain('The powerhouse of the cell.');
  });

  it('blocks 里的正文文本都出现在 HTML 里', async () => {
    const html = await renderDraft({
      title: 'Mitochondrion',
      values: { title: 'Mitochondrion' },
      blocks: { Definition: 'A membrane-bound organelle.', Diagram: 'See figure 1.' },
    });

    expect(html).toContain('Definition');
    expect(html).toContain('A membrane-bound organelle.');
    expect(html).toContain('Diagram');
    expect(html).toContain('See figure 1.');
  });

  it('空 values / blocks 渲染占位提示而不是报错', async () => {
    const html = await renderDraft({});

    expect(html).toContain('No fields were submitted for this entry.');
    expect(html).toContain('No body blocks were submitted for this entry.');
  });

  it('提供「Back to admin」与「New entry」链接', async () => {
    const html = await renderDraft({});

    expect(html).toContain('href="/admin"');
    expect(html).toContain('href="/admin/new"');
    expect(html).toContain('Back to admin');
    expect(html).toContain('New entry');
  });

  it('纯服务端渲染：HTML 里没有 <script', async () => {
    const html = await renderDraft({
      title: 'Mitochondrion',
      values: { title: 'Mitochondrion', sources: [{ label: 'IB Guide' }] },
      blocks: { Definition: 'kept' },
    });

    expect(html).not.toContain('<script');
  });

  // 组件渲染测试抓不到「页面忘了接线」。这一条静态守卫保证 entry 不存在但有 flash 时，
  // 编辑页渲染的是 DraftRecovery，而不是继续走只显示「Entry not found」的分支。
  it('编辑页把 DraftRecovery 接在 entry 不存在 + failure 存在的分支上', () => {
    const page = readFileSync(
      join(process.cwd(), 'src/pages/admin/edit/[kind]/[slug].astro'),
      'utf8',
    );

    expect(page).toContain(
      "import DraftRecovery from '../../../../components/admin/DraftRecovery.astro'",
    );
    expect(page).toMatch(/entry === undefined && failure !== null/);
    expect(page).toMatch(/<DraftRecovery/);
  });
});
