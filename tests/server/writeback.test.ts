import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadRepository } from '../../src/content-engine/load.ts';
import { searchEntries } from '../../src/server/search.ts';
import { saveEntry, withWriteLock, type SaveDraft, type SaveRoots } from '../../src/server/writeback.ts';

const TAXONOMY = readFileSync('content/taxonomy.json', 'utf8');
const KINDS = ['molecule', 'concept', 'case', 'resource', 'help'];

function run(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

interface World {
  repo: string;
  roots: SaveRoots;
  head: () => string;
  commits: () => number;
  dirty: () => string;
}

function makeWorld(): World {
  const root = mkdtempSync(join(tmpdir(), 'biobox-save-'));
  const remote = join(root, 'remote.git');
  const repo = join(root, 'repo');

  execFileSync('git', ['init', '--bare', '-b', 'main', remote], { encoding: 'utf8' });

  mkdirSync(repo);
  run(['init', '-b', 'main'], repo);
  run(['config', 'user.email', 'tester@example.com'], repo);
  run(['config', 'user.name', 'tester'], repo);
  run(['config', 'commit.gpgsign', 'false'], repo);

  const contentRoot = join(repo, 'content');
  const imagesRoot = join(repo, 'public', 'images');
  for (const kind of KINDS) mkdirSync(join(contentRoot, kind), { recursive: true });
  mkdirSync(imagesRoot, { recursive: true });
  writeFileSync(join(contentRoot, 'taxonomy.json'), TAXONOMY, 'utf8');

  run(['add', '.'], repo);
  run(['commit', '-m', 'init'], repo);
  run(['remote', 'add', 'origin', remote], repo);
  run(['push', '-u', 'origin', 'main'], repo);

  return {
    repo,
    roots: { repoRoot: repo, contentRoot, imagesRoot },
    head: () => run(['rev-parse', 'HEAD'], repo).trim(),
    commits: () => Number(run(['rev-list', '--count', 'HEAD'], repo).trim()),
    dirty: () => run(['status', '--porcelain'], repo),
  };
}

function draft(slug: string, intent: 'create' | 'update', overrides: Partial<SaveDraft> = {}): SaveDraft {
  return {
    kind: 'case',
    intent,
    fields: {
      title: 'Test case',
      slug,
      kind: 'case',
      units: ['unit-placeholder'],
      level: 'BOTH',
      tags: ['ecology'],
      sources: [{ label: 'Oxford IB Biology 2023, p.311' }],
      exampleQ: { question: 'Why?', answer: 'Because.' },
    },
    blocks: {
      Definition: 'D',
      Diagram: 'G',
      Background: 'B',
      Mechanism: 'M',
      Evidence: 'E',
    },
    image: null,
    ...overrides,
  };
}

describe('saveEntry：新建与修改', () => {
  it('场景 1+2：create 后 update，两次提交都符合模板', async () => {
    const world = makeWorld();

    const created = await saveEntry(draft('sample-new', 'create'), 'alice', world.roots);
    expect(created).toEqual({ ok: true, action: 'create', slug: 'sample-new' });
    expect(run(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
      'content(case/sample-new): create by alice',
    );

    const updated = await saveEntry(
      draft('sample-new', 'update', {
        fields: { ...draft('sample-new', 'update').fields, title: 'Renamed' },
      }),
      'bob',
      world.roots,
    );
    expect(updated).toEqual({ ok: true, action: 'update', slug: 'sample-new' });
    expect(run(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
      'content(case/sample-new): update by bob',
    );
    expect(world.commits()).toBe(3);
  });

  it('新建写入的文件可被读取路径解析，且服务端字段覆盖客户端伪造值', async () => {
    const world = makeWorld();
    const forged = draft('sample-new', 'create');
    forged.fields.author = 'attacker';
    forged.fields.updatedAt = '1999-01-01';
    forged.fields.kind = 'molecule';

    await saveEntry(forged, 'alice', world.roots);

    const entry = loadRepository(world.roots.contentRoot).bySlug.get('sample-new');
    expect(entry?.author).toBe('alice');
    expect(entry?.updatedAt).not.toBe('1999-01-01');
    expect(entry?.kind).toBe('case');
    expect(entry?.sample).toBe(true);
  });
});

describe('saveEntry：意图与占用', () => {
  it('场景 3：create 遇已占用 → 400 slug_taken，原文件未变、无新提交', async () => {
    const world = makeWorld();
    await saveEntry(draft('sample-taken', 'create'), 'alice', world.roots);
    const before = readFileSync(join(world.roots.contentRoot, 'case', 'sample-taken.md'), 'utf8');
    const commits = world.commits();

    const again = await saveEntry(draft('sample-taken', 'create'), 'bob', world.roots);

    expect(again).toEqual({ ok: false, status: 400, code: 'slug_taken', field: 'slug' });
    expect(readFileSync(join(world.roots.contentRoot, 'case', 'sample-taken.md'), 'utf8')).toBe(before);
    expect(world.commits()).toBe(commits);
  });

  it('场景 4：占用检查跨 kind（全局唯一）', async () => {
    const world = makeWorld();
    await saveEntry(draft('sample-global', 'create'), 'alice', world.roots);

    const other = await saveEntry(
      { ...draft('sample-global', 'create'), kind: 'concept' },
      'bob',
      world.roots,
    );

    expect(other).toEqual({ ok: false, status: 400, code: 'slug_taken', field: 'slug' });
    expect(existsSync(join(world.roots.contentRoot, 'concept', 'sample-global.md'))).toBe(false);
  });

  it('场景 5：update 遇不存在 → 404 entry_not_found', async () => {
    const world = makeWorld();
    const result = await saveEntry(draft('sample-missing', 'update'), 'alice', world.roots);
    expect(result).toEqual({ ok: false, status: 404, code: 'entry_not_found' });
    expect(world.dirty()).toBe('');
  });
});

describe('saveEntry：校验与路径', () => {
  it('场景 12：校验失败不落盘，并报出字段名', async () => {
    const world = makeWorld();
    const bad = draft('sample-bad', 'create');
    bad.fields.type = 'lipid';

    const result = await saveEntry(bad, 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 400, code: 'invalid_field', field: 'type' });
    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-bad.md'))).toBe(false);
    expect(world.dirty()).toBe('');
  });

  it('场景 13：路径白名单挡下穿越与非法 slug', async () => {
    const world = makeWorld();
    for (const slug of ['../evil', 'a/b', '..', 'UPPER', 'trailing-', '-leading', 'x'.repeat(61)]) {
      const result = await saveEntry(draft(slug, 'create'), 'alice', world.roots);
      expect(result.ok, slug).toBe(false);
      expect(result.ok === false && result.status, slug).toBe(400);
    }
    expect(world.dirty()).toBe('');
  });
});

describe('saveEntry：图片', () => {
  it('合法图片写入 public/images/{slug}.{ext} 并进入同一次提交', async () => {
    const world = makeWorld();
    const subject = draft('sample-photo', 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    subject.fields.imageAlt = 'A labelled diagram';
    const result = await saveEntry(subject, 'alice', world.roots);

    expect(result.ok).toBe(true);
    const written = readFileSync(join(world.roots.imagesRoot, 'sample-photo.png'));
    expect([...written]).toEqual([1, 2, 3]);
    // 关键：不只是文件落盘，词条必须真的引用它（否则前台显示不出来，且文件立刻成为孤儿）。
    expect(loadRepository(world.roots.contentRoot).bySlug.get('sample-photo')?.image).toBe(
      'sample-photo.png',
    );
    expect(run(['show', '--stat', '--format=%s', 'HEAD'], world.repo)).toContain(
      'public/images/sample-photo.png',
    );
  });

  it('大写扩展名、双后缀、svg、无扩展名一律 415', async () => {
    const world = makeWorld();
    for (const fileName of ['photo.PNG', 'photo.png.jpg', 'photo.svg', 'photo']) {
      const result = await saveEntry(
        draft('sample-photo', 'create', { image: { fileName, bytes: new Uint8Array([1]) } }),
        'alice',
        world.roots,
      );
      expect(result.ok, fileName).toBe(false);
      expect(result.ok === false && result.code, fileName).toBe('bad_image');
    }
    expect(world.dirty()).toBe('');
  });

  it('超过 1MB 的图片 413', async () => {
    const world = makeWorld();
    const result = await saveEntry(
      draft('sample-big', 'create', {
        image: { fileName: 'big.png', bytes: new Uint8Array(1024 * 1024 + 1) },
      }),
      'alice',
      world.roots,
    );
    expect(result).toEqual({ ok: false, status: 413, code: 'image_too_large' });
    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-big.md'))).toBe(false);
  });
});

describe('saveEntry：推送失败与回滚', () => {
  it('场景 6：远端不可达 → 409，HEAD 回退且工作区干净', async () => {
    const world = makeWorld();
    const before = world.head();
    const commits = world.commits();
    run(['remote', 'set-url', 'origin', join(world.repo, 'missing.git')], world.repo);

    const result = await saveEntry(draft('sample-offline', 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 409, code: 'push_conflict' });
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-offline.md'))).toBe(false);
  });

  it('场景 7：外部先推了同一文件 → 409，且文件仍是本侧原值', async () => {
    const world = makeWorld();
    const other = join(world.repo, '..', 'other');
    execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
    run(['config', 'user.email', 'other@example.com'], other);
    run(['config', 'user.name', 'other'], other);

    await saveEntry(draft('sample-shared', 'create'), 'alice', world.roots);
    const mine = readFileSync(join(world.roots.contentRoot, 'case', 'sample-shared.md'), 'utf8');
    const before = world.head();

    execFileSync('git', ['pull'], { cwd: other, encoding: 'utf8' });
    writeFileSync(join(other, 'content', 'case', 'sample-shared.md'), 'theirs\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'theirs'], other);
    run(['push'], other);

    const result = await saveEntry(
      draft('sample-shared', 'update', {
        fields: { ...draft('sample-shared', 'update').fields, title: 'Mine' },
      }),
      'alice',
      world.roots,
    );

    expect(result).toEqual({ ok: false, status: 409, code: 'push_conflict' });
    expect(readFileSync(join(world.roots.contentRoot, 'case', 'sample-shared.md'), 'utf8')).toBe(mine);
    expect(world.head()).toBe(before);
    expect(world.dirty()).toBe('');
  });
});

describe('saveEntry：并发与串行', () => {
  it('场景 8：同一 slug 串行写 5 次 → 5 条提交', async () => {
    const world = makeWorld();
    await saveEntry(draft('sample-serial', 'create'), 'alice', world.roots);
    const before = world.commits();

    for (let index = 0; index < 5; index += 1) {
      const next = draft('sample-serial', 'update');
      next.fields.title = `Serial ${index}`;
      const result = await saveEntry(next, 'alice', world.roots);
      expect(result.ok).toBe(true);
    }

    expect(world.commits()).toBe(before + 5);
    expect(world.dirty()).toBe('');
  });

  it('场景 9：并发写同一 slug 的 10 个请求全部成功 → 10 条提交，无脏工作区', async () => {
    const world = makeWorld();
    await saveEntry(draft('sample-race', 'create'), 'alice', world.roots);
    const before = world.commits();

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) => {
        const next = draft('sample-race', 'update');
        next.fields.title = `Race ${index}`;
        return saveEntry(next, 'alice', world.roots);
      }),
    );

    expect(results.every((result) => result.ok)).toBe(true);
    expect(world.commits()).toBe(before + 10);
    expect(world.dirty()).toBe('');
    expect(loadRepository(world.roots.contentRoot).bySlug.get('sample-race')?.title).toMatch(/^Race /);
  });

  it('withWriteLock 串行化：任务不重叠', async () => {
    const order: string[] = [];
    const task = (name: string) => async () => {
      order.push(`${name}:start`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push(`${name}:end`);
      return name;
    };

    await Promise.all([
      withWriteLock(task('a')),
      withWriteLock(task('b')),
      withWriteLock(task('c')),
    ]);

    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end']);
  });

  it('withWriteLock：前一个任务抛错不会卡住后续任务', async () => {
    const failing = withWriteLock(async () => {
      throw new Error('boom');
    });
    await expect(failing).rejects.toThrow('boom');

    await expect(withWriteLock(async () => 'ok')).resolves.toBe('ok');
  });
});

describe('saveEntry：索引重建', () => {
  it('场景 10：保存成功后调用 rebuild 一次', async () => {
    const world = makeWorld();
    let calls = 0;
    const roots = { ...world.roots, rebuild: () => (calls += 1) };

    await saveEntry(draft('sample-indexed', 'create'), 'alice', roots);

    expect(calls).toBe(1);
  });

  it('失败路径不调用 rebuild', async () => {
    const world = makeWorld();
    let calls = 0;
    const roots = { ...world.roots, rebuild: () => (calls += 1) };

    await saveEntry(draft('sample-missing', 'update'), 'alice', roots);

    expect(calls).toBe(0);
  });

  it('场景 10（真实索引）：不注入 rebuild，保存后同进程内立刻可被搜索命中', async () => {
    const world = makeWorld();
    const original = process.cwd();
    process.chdir(world.repo);
    try {
      const next = draft('sample-zebra', 'create');
      next.fields.title = 'Zebra migration study';

      const result = await saveEntry(next, 'alice', world.roots);
      expect(result.ok).toBe(true);

      expect(searchEntries('zebra').map((entry) => entry.slug)).toContain('sample-zebra');
    } finally {
      process.chdir(original);
    }
  });
});
