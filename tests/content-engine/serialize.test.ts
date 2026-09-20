import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitEntryFile } from '../../src/content-engine/frontmatter.ts';
import { loadRepository } from '../../src/content-engine/load.ts';
import { renderBody, serializeEntry } from '../../src/content-engine/serialize.ts';
import type { Entry } from '../../src/content-engine/types.ts';
import {
  FIXTURE_CASE_SLUG,
  FIXTURE_TAXONOMY,
  fixtureFiles,
  makeFixtureWorld,
} from '../fixtures/content.ts';

// F-06：往返一致性读 tests/fixtures/ 的临时仓库，不再读真实 content/ 的 5 条样例。
const CASE_IMAGE = `${FIXTURE_CASE_SLUG}.png`;

let entries: Entry[];
let term: Entry;

beforeAll(() => {
  const world = makeFixtureWorld(
    fixtureFiles({
      case: { title: 'Eutrophication', image: CASE_IMAGE, imageAlt: 'A labelled diagram' },
    }),
  );
  writeFileSync(join(world.imagesRoot, CASE_IMAGE), new Uint8Array([1, 2, 3]));

  entries = loadRepository(world.contentDir).entries;
  const found = entries.find((entry) => entry.kind === 'case');
  if (found === undefined) throw new Error('fixture 缺少 case 条目');
  term = found;
});

const withoutPath = (entry: Entry): Omit<Entry, 'path'> => {
  const copy: Partial<Entry> = { ...entry };
  delete copy.path;
  return copy as Omit<Entry, 'path'>;
};

function roundTrip(entry: Entry): Entry {
  const root = mkdtempSync(join(tmpdir(), 'biobox-serialize-'));
  // DEC-9 拓扑：content/ 与 public/images/ 同级；被引用的图片必须真实存在，读取路径才会放行。
  const directory = join(root, 'content');
  const imagesRoot = join(root, 'public', 'images');
  mkdirSync(join(directory, entry.kind), { recursive: true });
  mkdirSync(imagesRoot, { recursive: true });
  writeFileSync(join(directory, 'taxonomy.json'), FIXTURE_TAXONOMY, 'utf8');
  writeFileSync(join(directory, entry.kind, `${entry.slug}.md`), serializeEntry(entry), 'utf8');
  if (entry.image !== null) writeFileSync(join(imagesRoot, entry.image), new Uint8Array([1, 2, 3]));

  const reloaded = loadRepository(directory).bySlug.get(entry.slug);
  if (reloaded === undefined) throw new Error(`往返后找不到 ${entry.slug}`);
  return reloaded;
}

describe('serializeEntry 往返一致', () => {
  it('五个 kind 的 fixture 各往返一次，除 path 外全字段相等', () => {
    expect(entries).toHaveLength(5);
    for (const entry of entries) {
      expect(withoutPath(roundTrip(entry)), `${entry.kind}/${entry.slug}`).toEqual(withoutPath(entry));
    }
  });

  it('往返后 path 指向新根下同一相对位置', () => {
    const entry = entries[0];
    expect(entry).toBeDefined();
    expect(roundTrip(entry as Entry).path.endsWith(`/${entry?.kind}/${entry?.slug}.md`)).toBe(true);
  });

  it('序列化产物是可被重新解析的完整文件（以 --- 开头且含结束分隔符）', () => {
    const text = serializeEntry(entries[0] as Entry);
    expect(text.startsWith('---\n')).toBe(true);
    expect(text.split('\n').filter((line) => line === '---')).toHaveLength(2);
  });
});

describe('serializeEntry 字段取舍', () => {
  it('可空字段为空时不写入该字段', () => {
    const text = serializeEntry({ ...term, image: null, imageAlt: null, caption: null });
    expect(text).not.toContain('image:');
    expect(text).not.toContain('imageAlt:');
    expect(text).not.toContain('caption:');
  });

  it('有图时 image 与 imageAlt 同时写入', () => {
    const text = serializeEntry({ ...term, image: 'sample-x.png', imageAlt: '示意图' });
    expect(text).toContain('image: sample-x.png');
    expect(text).toContain('imageAlt: 示意图');
  });

  it('sample 为 false 时不写 sample 字段', () => {
    expect(serializeEntry({ ...term, sample: false })).not.toContain('sample:');
    expect(serializeEntry({ ...term, sample: true })).toContain('sample: true');
  });

  it('definition 不作为 frontmatter 字段写出（它来自正文块）', () => {
    const text = serializeEntry(term);
    const frontmatter = text.split('---')[1] as string;
    expect(frontmatter).not.toContain('definition');
    expect(text).toContain(`## Definition`);
  });
});

describe('格式稳定性', () => {
  it('fixture 再序列化不丢字段也不多字段（字段顺序可能被重排）', () => {
    for (const entry of entries) {
      const before = splitEntryFile(readFileSync(entry.path, 'utf8'), entry.path).frontmatter;
      const after = splitEntryFile(serializeEntry(entry), entry.path).frontmatter;
      expect(Object.keys(after).sort(), `${entry.kind}/${entry.slug}`).toEqual(
        Object.keys(before).sort(),
      );
    }
  });

  it('序列化是幂等的（写回 → 读回 → 再写回，字节不变）', () => {
    for (const entry of entries) {
      const once = serializeEntry(entry);
      const twice = serializeEntry(roundTrip(entry));
      expect(twice, `${entry.kind}/${entry.slug}`).toBe(once);
    }
  });

  it('标量数组写成流式，对象数组保持块状', () => {
    const text = serializeEntry({ ...term, tags: ['ecology', 'eutrophication'] });
    expect(text).toContain('tags: [ecology, eutrophication]');
    expect(text).toContain('sources:\n  - label:');
  });
});

describe('renderBody', () => {
  it('case 按 BODY_BLOCKS 固定顺序渲染', () => {
    const body = renderBody('case', {
      Evidence: 'E',
      Definition: 'D',
      Mechanism: 'M',
      Diagram: 'G',
      Background: 'B',
    });
    expect(body).toBe(
      '## Definition\nD\n\n## Diagram\nG\n\n## Background\nB\n\n## Mechanism\nM\n\n## Evidence\nE',
    );
  });

  it('molecule 为 Definition → Diagram', () => {
    expect(renderBody('molecule', { Diagram: 'G', Definition: 'D' })).toBe(
      '## Definition\nD\n\n## Diagram\nG',
    );
  });

  it('help 只有 Answer', () => {
    expect(renderBody('help', { Answer: 'A' })).toBe('## Answer\nA');
  });

  it('resource 无正文块 → 空串', () => {
    expect(renderBody('resource', {})).toBe('');
  });

  it('顺序权威只有一处：输入顺序不影响输出顺序', () => {
    const ordered = renderBody('concept', { Definition: 'D', Diagram: 'G' });
    const shuffled = renderBody('concept', { Diagram: 'G', Definition: 'D' });
    expect(shuffled).toBe(ordered);
  });
});
