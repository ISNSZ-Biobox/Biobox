import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { loadRepository } from '../../src/content-engine/load.ts';
import { IMAGE_MAX_BYTES, KINDS, SAMPLE_MAX_COUNT } from '../../src/content-engine/types.ts';
import { searchEntries } from '../../src/server/search.ts';
import { saveEntry, withWriteLock, type SaveDraft, type SaveRoots } from '../../src/server/writeback.ts';

// renameSync 失败无法用真实 fs 稳定触发，且不能用「目标路径是目录」代替：写回层会先
// readFileSync 生成还原计划，目录会以 EISDIR 提前失败，根本走不到 atomic 的写入。
// 这里用文件级 partial mock 只替换 renameSync，其余 fs 调用仍是真实实现。
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    renameSync: vi.fn(actual.renameSync),
  };
});

const realRename = vi.mocked(renameSync).getMockImplementation();

function failRenameTo(predicate: (destination: string) => boolean): void {
  vi.mocked(renameSync).mockImplementation((from, to) => {
    if (predicate(String(to))) throw new Error('shim: renameSync failed');
    realRename?.(from, to);
  });
}

function restoreRename(): void {
  vi.mocked(renameSync).mockReset();
  if (realRename !== undefined) vi.mocked(renameSync).mockImplementation(realRename);
}

const TAXONOMY = readFileSync('content/taxonomy.json', 'utf8');

function run(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

// 断言「没有产生提交 / 没有 HEAD」时要看 git 的退出码：execFileSync 在非零退出时抛错。
function tryRun(args: string[], cwd: string): string | null {
  try {
    return run(args, cwd);
  } catch {
    return null;
  }
}

interface World {
  repo: string;
  roots: SaveRoots;
  head: () => string;
  commits: () => number;
  dirty: () => string;
}

/**
 * F-01：Git 不跟踪空目录，样例退役后的干净 checkout 里五个 kind 目录与 public/images 都不存在。
 * `scaffold` 决定临时仓库初始化后留下什么：'taxonomy' 只留 content/taxonomy.json，
 * 'none' 连 content/ 都没有（用一个与 content 无关的 README 保证初始提交存在）。
 * `commit: false` 落在 `git init` 之后、任何提交之前：仓库没有 HEAD（F-17 后续回归用）。
 */
function makeWorld(
  options: { scaffold?: 'full' | 'taxonomy' | 'none'; commit?: boolean } = {},
): World {
  const scaffold = options.scaffold ?? 'full';
  const commit = options.commit ?? true;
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
  if (scaffold === 'none') {
    writeFileSync(join(repo, 'README.md'), '# empty repository\n', 'utf8');
  } else {
    mkdirSync(contentRoot, { recursive: true });
    writeFileSync(join(contentRoot, 'taxonomy.json'), TAXONOMY, 'utf8');
  }
  if (scaffold === 'full') {
    for (const kind of KINDS) mkdirSync(join(contentRoot, kind), { recursive: true });
    mkdirSync(imagesRoot, { recursive: true });
  }

  if (commit) {
    run(['add', '.'], repo);
    run(['commit', '-m', 'init'], repo);
    run(['remote', 'add', 'origin', remote], repo);
    run(['push', '-u', 'origin', 'main'], repo);
  }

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
  // 阶段 1B：远端不可达时 push 结果未知——远端可能已经接受了这次提交（超时 / 连接中断），
  // 本地回滚会让两侧分叉。必须保留本地提交与文件，返回稳定 503 push_state_unknown，
  // 且不得调用 rollback（reset --mixed 一次都不能发生）。
  it('场景 6：远端不可达 → 503 push_state_unknown，HEAD/文件不回滚、不自动 reset', async () => {
    const world = makeWorld();
    const before = world.head();
    const commits = world.commits();
    run(['remote', 'set-url', 'origin', join(world.repo, 'missing.git')], world.repo);
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-offline', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({
        ok: false,
        status: 503,
        code: 'push_state_unknown',
        state: 'unknown',
      });
      // 不自动 reset / 回滚：远端可能已接受，本地 reset 会让两侧分叉。
      expect(resets).toBe(0);
      // 只记录这一条未知状态日志，不走回滚路径。
      expect(errorLog).toHaveBeenCalledTimes(1);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('push state unknown'),
        expect.objectContaining({ code: 'push_state_unknown', state: 'unknown' }),
      );
      // 日志必须明确不要重试（阶段 1B 契约）。
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('do not retry'),
        expect.anything(),
      );
    } finally {
      errorLog.mockRestore();
    }

    // 本地提交与目标文件保持原样，等待人工核对远端。
    expect(world.head()).not.toBe(before);
    expect(world.commits()).toBe(commits + 1);
    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-offline.md'))).toBe(true);
    expect(world.dirty()).toBe('');
  });

  // 阶段 1B 后续：push 结果未知时不能 reset HEAD，但 stale 清单里未跟踪的孤儿图没有进入
  // 本地提交。旧实现只把它删掉，未知状态就让它永久丢失；现在 best-effort 放回工作区，
  // 仍然不进 index（未跟踪文件不该因为这次失败被 Git 纳入）。
  it('远端不可达（push_state_unknown）：本地提交保留，未跟踪 stale 图被放回且仍未跟踪', async () => {
    const world = makeWorld();
    const slug = 'sample-unknown-orphan';
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    // 孤儿图从未 git add：模拟上一次失败保存 / 手工遗留的合法小写扩展名图片。
    const orphan = join(world.roots.imagesRoot, `${slug}.jpg`);
    writeFileSync(orphan, 'orphan\n', 'utf8');
    const before = world.head();
    const commits = world.commits();
    run(['remote', 'set-url', 'origin', join(world.repo, 'missing.git')], world.repo);
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft(slug, 'update'), 'alice', world.roots),
      );

      expect(result).toEqual({
        ok: false,
        status: 503,
        code: 'push_state_unknown',
        state: 'unknown',
      });
      // 仍然不 reset / 不 rollback：本地提交原样保留。
      expect(resets).toBe(0);
      // 只有「push state unknown」这一条日志：放回未跟踪孤儿图没有失败，也没有升级成回滚。
      expect(errorLog).toHaveBeenCalledTimes(1);
    } finally {
      errorLog.mockRestore();
    }

    expect(world.head()).not.toBe(before);
    expect(world.commits()).toBe(commits + 1);
    // 已跟踪旧图随提交删除（工作区与本地提交一致）。
    expect(existsSync(join(world.roots.imagesRoot, `${slug}.png`))).toBe(false);
    // 未跟踪孤儿图被放回，且仍然没有被 Git 纳入。
    expect(readFileSync(orphan, 'utf8')).toBe('orphan\n');
    expect(run(['ls-files', '--', `public/images/${slug}.jpg`], world.repo).trim()).toBe('');
    // 目录里已没有跟踪文件（png 随提交删除），git status 会把未跟踪目录折叠成 `?? public/`；
    // 用 --untracked-files=all 精确断言孤儿图确实在 index 之外且存在。
    expect(run(['status', '--porcelain', '--untracked-files=all'], world.repo)).toBe(
      `?? public/images/${slug}.jpg\n`,
    );
  });

  // 只读复核修复：push 状态未知也可能发生在 rebase 停在冲突之后（fetch 端点可达、push 端点
  // 不可达）：images 目录可能已被 rebase prune。best-effort 放回未跟踪孤儿图前必须重建父目录，
  // 否则放回以 ENOENT 失败、孤儿图仍永久丢失；放回失败也仍只记日志，不升级成 rollback_failed。
  it('rebase 清掉 images 目录后 push 状态未知：孤儿图仍被放回、目录重建、仍是 503', async () => {
    const world = makeWorld();
    const slug = 'sample-unknown-empty-dir';
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    // fetch 端点可达（pull --rebase 会真的跑到冲突），push 端点不存在（远端状态无法确认）。
    run(
      ['remote', 'set-url', '--push', 'origin', join(world.repo, '..', 'missing-push.git')],
      world.repo,
    );

    const other = join(world.repo, '..', 'other');
    execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
    run(['config', 'user.email', 'other@example.com'], other);
    run(['config', 'user.name', 'other'], other);
    run(['config', 'commit.gpgsign', 'false'], other);
    writeFileSync(join(other, 'content', 'case', `${slug}.md`), 'theirs\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'theirs'], other);
    run(['push'], other);

    // 未跟踪孤儿图：从未 git add，会随保存被删除；目录会因 rebase 重放删除而变空并被 prune。
    const orphanImage = join(world.roots.imagesRoot, `${slug}.jpg`);
    writeFileSync(orphanImage, 'orphan\n', 'utf8');
    const before = world.head();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft(slug, 'update'), 'alice', world.roots),
      );

      expect(result).toEqual({
        ok: false,
        status: 503,
        code: 'push_state_unknown',
        state: 'unknown',
      });
      // 未知状态仍然不 reset / 不回滚。
      expect(resets).toBe(0);
      // 只有「push state unknown」一条日志：放回没有失败（父目录已按需重建）。
      expect(errorLog).toHaveBeenCalledTimes(1);
    } finally {
      errorLog.mockRestore();
    }

    // 目录被重建、孤儿图按原字节放回，且仍未被 Git 纳入；本地提交保留（不 reset）。
    expect(existsSync(world.roots.imagesRoot)).toBe(true);
    expect(readFileSync(orphanImage, 'utf8')).toBe('orphan\n');
    expect(run(['ls-files', '--', `public/images/${slug}.jpg`], world.repo).trim()).toBe('');
    expect(run(['rev-parse', 'main'], world.repo).trim()).not.toBe(before);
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

// 写入前准备阶段（任何产品写入之前）的 Git / 文件系统失败必须按既有保存失败契约返回 500
// write_failed：既不把异常抛成框架级 500，也不能进入 rollback（此时没有可回滚的状态）。
// 原始异常必须带 context 进日志，不能静默吞掉。
describe('saveEntry：写入前准备失败（F-17 后续）', () => {
  it('仓库不可用（没有 .git）→ 500 write_failed，不落盘、不 rollback，日志带 head-of', async () => {
    const world = makeWorld();
    rmSync(join(world.repo, '.git'), { recursive: true, force: true });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-no-git', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      // 尚无产品写入：reset --mixed 一次都不能被调用（调用了才说明错误地走了 rollback）。
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({
          code: 'write_failed',
          context: 'head-of',
          error: expect.any(Error),
        }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-no-git.md'))).toBe(false);
  });

  // index 快照失败无法用「删掉 .git」触发：那一步在 headOf 就失败了。把 index 换成目录可以让
  // `git rev-parse --git-path index` 仍解析成功、而 readFileSync 以 EISDIR 抛错，从而只命中快照分支。
  it('index 快照失败（.git/index 是目录）→ 500 write_failed，不落盘、不 rollback，日志带 index-snapshot', async () => {
    const world = makeWorld();
    const before = world.head();
    const commits = world.commits();
    rmSync(join(world.repo, '.git', 'index'), { force: true });
    mkdirSync(join(world.repo, '.git', 'index'));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-bad-index', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({
          code: 'write_failed',
          context: 'index-snapshot',
          error: expect.any(Error),
        }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-bad-index.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
  });

  // F-17 后续回归：`git init` 后从未 commit 的仓库里 `git rev-parse HEAD` 以 128 退出，却把实参
  // 'HEAD' 回显到 stdout。只看 stdout 会让写回层带着 preHead='HEAD' 落盘、commit，失败后
  // `git reset --mixed HEAD` 又指向本次提交，于是目标文件 / 提交 / index 都留在仓库里，调用方
  // 还会拿到 rollback_failed。必须在任何产品写入之前 fail closed。
  it('无 HEAD 仓库（git init 后无提交）→ 500 write_failed，不建文件、不提交、不 rollback', async () => {
    const world = makeWorld({ commit: false });
    const target = join(world.roots.contentRoot, 'case', 'sample-no-head.md');
    const index = join(world.repo, '.git', 'index');
    expect(tryRun(['rev-parse', '--verify', 'HEAD'], world.repo)).toBeNull();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-no-head', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({
          code: 'write_failed',
          context: 'head-of',
          error: expect.any(Error),
        }),
      );
    } finally {
      errorLog.mockRestore();
    }

    // 产品文件、提交与 index 都没有被触碰。
    expect(existsSync(target)).toBe(false);
    expect(tryRun(['rev-parse', '--verify', 'HEAD'], world.repo)).toBeNull();
    expect(run(['for-each-ref', '--format=%(refname)'], world.repo).trim()).toBe('');
    expect(Number(run(['rev-list', '--count', '--all'], world.repo).trim())).toBe(0);
    expect(existsSync(index)).toBe(false);
  });

  // F-01 的目录按需创建发生在快照之后、任何文件写入之前：失败时同样没有可回滚的状态，
  // 原始异常必须带 context 进日志，端点层仍按 write_failed 稳定映射。
  it('目录创建失败（content/case 是普通文件）→ 500 write_failed，不 rollback，日志带 ensure-directory', async () => {
    const world = makeWorld();
    const casePath = join(world.roots.contentRoot, 'case');
    rmSync(casePath, { recursive: true, force: true });
    writeFileSync(casePath, 'case path is a regular file\n', 'utf8');
    run(['add', '.'], world.repo);
    run(['commit', '-m', 'case path is a file'], world.repo);
    const before = world.head();
    const commits = world.commits();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('dir-fail', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('cannot create target directory'),
        expect.objectContaining({
          code: 'write_failed',
          context: 'ensure-directory',
          error: expect.any(Error),
        }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(readFileSync(casePath, 'utf8')).toBe('case path is a regular file\n');
    expect(existsSync(join(casePath, 'dir-fail.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });
});

// F-17：rollback 自身失败无法用真实 fs / git 稳定触发，用 PATH 上的 git shim 让 `reset --mixed`
// 失败，并把每次调用追加到日志：既能构造回滚失败，也能断言回滚只被尝试一次（不重复产生副作用）。
async function withFailingGitReset<T>(body: () => Promise<T>): Promise<{ result: T; resets: number }> {
  const directory = mkdtempSync(join(tmpdir(), 'biobox-writeback-shim-'));
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const log = join(directory, 'reset-calls.log');
  writeFileSync(
    join(directory, 'git'),
    `#!/bin/sh\nif [ "$1" = reset ] && [ "$2" = --mixed ]; then\n  printf 'call\\n' >> "${log}"\n  echo 'shim: refusing reset --mixed' 1>&2\n  exit 1\nfi\nexec "${real}" "$@"\n`,
    { mode: 0o755 },
  );

  const original = process.env.PATH;
  process.env.PATH = `${directory}:${original ?? ''}`;
  try {
    const result = await body();
    const logged = existsSync(log) ? readFileSync(log, 'utf8') : '';
    return { result, resets: logged.split('\n').filter((line) => line !== '').length };
  } finally {
    process.env.PATH = original;
    rmSync(directory, { recursive: true, force: true });
  }
}

// F-17：回滚自身失败时本地 HEAD / index / 工作区与远端状态都无法确认。saveEntry 必须返回
// code=rollback_failed + state='unknown' 的稳定 outcome，而不是把 rollback 的异常冒泡出去。
describe('saveEntry：回滚自身失败（F-17）', () => {
  // 明确的 push conflict（远端可达且不含本地提交）仍走既有回滚路径；回滚自身失败时返回
  // 500 rollback_failed / state unknown。用真实冲突触发回滚（远端不可达现在是 503 未知，不回滚）。
  it('push 冲突且 reset --mixed 也失败 → 500 rollback_failed / state unknown，不抛异常且只回滚一次', async () => {
    const world = makeWorld();
    const other = join(world.repo, '..', 'other');
    execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
    run(['config', 'user.email', 'other@example.com'], other);
    run(['config', 'user.name', 'other'], other);
    run(['config', 'commit.gpgsign', 'false'], other);

    // 外部先以同一路径推送不同内容：本次保存的 push 非快进，pull --rebase 必然冲突。
    mkdirSync(join(other, 'content', 'case'), { recursive: true });
    writeFileSync(join(other, 'content', 'case', 'sample-rollback-fail.md'), 'theirs\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'theirs'], other);
    run(['push'], other);

    const before = world.head();
    const commits = world.commits();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-rollback-fail', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({
        ok: false,
        status: 500,
        code: 'rollback_failed',
        state: 'unknown',
      });
      // 只回滚一次：failed() 内部已经消费了回滚异常，外层 catch 不会再回滚一次。
      expect(resets).toBe(1);
      // 回滚失败意味着 HEAD 不会退回保存前：本地状态未知，不能假装成功或干净。
      expect(world.head()).not.toBe(before);
      expect(world.commits()).toBe(commits + 1);
      // 日志带稳定字段，便于线上定位是哪条失败路径触发了回滚。
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('rollback failed'),
        expect.objectContaining({
          code: 'rollback_failed',
          state: 'unknown',
          origin: 'push_conflict',
        }),
      );
    } finally {
      errorLog.mockRestore();
    }
  });

  it('写入中途抛错且 rollback 也失败 → 返回稳定 rollback_failed，而不是重新抛未分类异常', async () => {
    const world = makeWorld();
    const mdPath = join(world.roots.contentRoot, 'case', 'sample-rollback-throw.md');
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    failRenameTo((destination) => destination === mdPath);
    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-rollback-throw', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({
        ok: false,
        status: 500,
        code: 'rollback_failed',
        state: 'unknown',
      });
      expect(resets).toBe(1);
      // 原始异常没有被吞掉：它和回滚异常一起进日志。
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('rollback failed'),
        expect.objectContaining({ origin: 'unexpected', originalError: expect.any(Error) }),
      );
    } finally {
      restoreRename();
      errorLog.mockRestore();
    }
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
function commitFiles(world: World): string[] {
  return run(['show', '--name-only', '--format=', 'HEAD'], world.repo)
    .split('\n')
    .filter((line) => line.trim() !== '');
}

function remoteFiles(world: World): string[] {
  return run(
    ['--git-dir', join(world.repo, '..', 'remote.git'), 'ls-tree', '-r', '--name-only', 'main'],
    world.repo,
  )
    .split('\n')
    .filter((line) => line.trim() !== '');
}

// 保存前 index 里已有的无关 staged 改动：commit 必须限定在本次保存产生的路径上，
// 否则会连无关文件一起 commit 并 push（ITEM-5 change review 第 1 轮 R1）。
function stageUnrelated(world: World): string {
  const unrelated = join('notes', 'unrelated.txt');
  mkdirSync(join(world.repo, 'notes'), { recursive: true });
  writeFileSync(join(world.repo, unrelated), 'staged before this save, not part of it\n', 'utf8');
  run(['add', '--', unrelated], world.repo);
  return unrelated;
}

describe('saveEntry：提交范围只限本次文件（ITEM-5 R1）', () => {
  it('create：无关 staged 文件不被 commit / push，且仍保持 staged', async () => {
    const world = makeWorld();
    const unrelated = stageUnrelated(world);

    const result = await saveEntry(draft('sample-scope', 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug: 'sample-scope' });
    expect(commitFiles(world)).toEqual(['content/case/sample-scope.md']);
    expect(world.dirty()).toContain(`A  ${unrelated}`);
    expect(remoteFiles(world)).not.toContain(unrelated);
  });

  it('update + 图片换扩展名：本次提交含内容文件与本次图片（含旧图删除），不含无关文件', async () => {
    const world = makeWorld();
    const first = draft('sample-scope-image', 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    const unrelated = stageUnrelated(world);

    const second = draft('sample-scope-image', 'update', {
      image: { fileName: 'photo.jpg', bytes: new Uint8Array([4, 5]) },
    });
    second.fields.imageAlt = 'A labelled diagram, jpeg';
    const result = await saveEntry(second, 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'update', slug: 'sample-scope-image' });
    expect(commitFiles(world).sort()).toEqual(
      [
        'content/case/sample-scope-image.md',
        'public/images/sample-scope-image.jpg',
        'public/images/sample-scope-image.png',
      ].sort(),
    );
    expect(existsSync(join(world.roots.imagesRoot, 'sample-scope-image.png'))).toBe(false);
    expect(world.dirty()).toContain(`A  ${unrelated}`);
    expect(remoteFiles(world)).not.toContain(unrelated);
  });

  it('no-op update：--allow-empty 语义保留（仍产生一条提交），无关 staged 文件不入提交', async () => {
    const world = makeWorld();
    expect((await saveEntry(draft('sample-scope-noop', 'create'), 'alice', world.roots)).ok).toBe(
      true,
    );
    const before = world.commits();
    const unrelated = stageUnrelated(world);

    const result = await saveEntry(draft('sample-scope-noop', 'update'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'update', slug: 'sample-scope-noop' });
    expect(world.commits()).toBe(before + 1);
    expect(run(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
      'content(case/sample-scope-noop): update by alice',
    );
    expect(commitFiles(world)).toEqual([]);
    expect(world.dirty()).toContain(`A  ${unrelated}`);
  });
});

// 回滚不能摧毁调用方保存前的暂存区：`git reset --mixed` 会把整个 index 重置为 preHead，
// 因此 rollback 必须用保存前的 index 快照把它恢复回来（ITEM-5 评审 R2 的暂存副作用面）。
describe('saveEntry：推送失败回滚保留调用方暂存区', () => {
  // 远端可达且明确不含本地提交（外部先推同一路径）→ 明确 conflict，仍走既有回滚路径；
  // 回滚必须把调用方保存前的 staged 状态原样放回（远端不可达在阶段 1B 变为 unknown，不回滚）。
  it('create 推送冲突 → 409，HEAD/目标文件回退，保存前的无关 staged 文件仍 staged', async () => {
    const world = makeWorld();
    const other = join(world.repo, '..', 'other');
    execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
    run(['config', 'user.email', 'other@example.com'], other);
    run(['config', 'user.name', 'other'], other);
    run(['config', 'commit.gpgsign', 'false'], other);

    const unrelated = stageUnrelated(world);
    const stagedContent = 'staged before this save, not part of it\n';
    const before = world.head();

    // 外部先推同一路径：本次 push 非快进 → conflict。
    mkdirSync(join(other, 'content', 'case'), { recursive: true });
    writeFileSync(join(other, 'content', 'case', 'sample-staged-rollback.md'), 'theirs\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'theirs'], other);
    run(['push'], other);

    const result = await saveEntry(draft('sample-staged-rollback', 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 409, code: 'push_conflict' });
    expect(world.head()).toBe(before);
    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-staged-rollback.md'))).toBe(false);
    expect(world.dirty()).toContain(`A  ${unrelated}`);
    expect(run(['diff', '--cached', '--name-only'], world.repo).trim()).toBe(unrelated);
    expect(run(['show', `:${unrelated}`], world.repo)).toBe(stagedContent);
  });

  // ITEM-5 最新评审 D：R1 的 commit --only 会故意把无关 staged 条目留在 index 里。
  // 若此时首次 push 非快进，旧实现仍会 pull --rebase：脏工作区下要么失败、要么 autostash，
  // 因此期望 fail closed——直接 409，并回滚到保存前的 HEAD / 文件 / index。
  // 打开 autostash 是为了让「不再 rebase」可观测：旧实现会 rebase 成功并推送，返回 ok。
  it('无关 staged 文件 + 远端非快进 → 409，不 rebase/autostash，HEAD/文件/index 原样保留，无关文件不推送', async () => {
    const world = makeWorld();
    const other = join(world.repo, '..', 'other');
    execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
    run(['config', 'user.email', 'other@example.com'], other);
    run(['config', 'user.name', 'other'], other);
    run(['config', 'commit.gpgsign', 'false'], other);

    const unrelated = stageUnrelated(world);
    const stagedContent = 'staged before this save, not part of it\n';
    run(['config', 'rebase.autostash', 'true'], world.repo);

    writeFileSync(join(other, 'remote-advance.md'), 'advance\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'remote advance'], other);
    run(['push'], other);

    const before = world.head();
    const commits = world.commits();

    const result = await saveEntry(draft('sample-dirty-remote', 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 409, code: 'push_conflict' });
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-dirty-remote.md'))).toBe(false);
    expect(world.dirty()).toContain(`A  ${unrelated}`);
    expect(run(['diff', '--cached', '--name-only'], world.repo).trim()).toBe(unrelated);
    expect(run(['show', `:${unrelated}`], world.repo)).toBe(stagedContent);
    expect(existsSync(join(world.repo, '.git', 'rebase-merge'))).toBe(false);
    expect(existsSync(join(world.repo, '.git', 'rebase-apply'))).toBe(false);
    expect(run(['stash', 'list'], world.repo).trim()).toBe('');
    expect(remoteFiles(world)).toContain('remote-advance.md');
    expect(remoteFiles(world)).not.toContain(unrelated);
  });

  // 阶段 1B 后续：stale 图片可能是「已跟踪旧图 + 从未被 Git 跟踪的同 slug 孤儿图」混合。
  // 旧实现只把已跟踪的放进还原计划，明确冲突回滚后未跟踪孤儿图永久丢失。两类都必须恢复，
  // 但未跟踪文件不进入 git add / commit 的 pathspec（它从未属于任何提交）。
  it('推送冲突回滚：已跟踪旧图与未跟踪同 slug 孤儿图都恢复，孤儿图仍未被 Git 纳入', async () => {
    const world = makeWorld();

    const slug = 'sample-stale-restore';
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    // 目录里保留一个别的跟踪图片：rebase 的 worktree 操作会清掉「变空」的目录，而本回归只验证
    // 还原计划是否覆盖未跟踪孤儿图，不引入无关的空目录边界。
    writeFileSync(join(world.roots.imagesRoot, 'keep.png'), 'keep\n', 'utf8');
    run(['add', 'public/images/keep.png'], world.repo);
    run(['commit', '-m', 'keep an image in the directory'], world.repo);
    run(['push'], world.repo);

    // 外部 clone 放在以上提交都已推送之后：随后的 theirs 才能快进推到远端。
    const other = join(world.repo, '..', 'other');
    execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
    run(['config', 'user.email', 'other@example.com'], other);
    run(['config', 'user.name', 'other'], other);
    run(['config', 'commit.gpgsign', 'false'], other);

    const trackedImage = join(world.roots.imagesRoot, `${slug}.png`);
    const orphanImage = join(world.roots.imagesRoot, `${slug}.jpg`);
    writeFileSync(orphanImage, 'orphan\n', 'utf8');
    const entryPath = join(world.roots.contentRoot, 'case', `${slug}.md`);
    const entryBefore = readFileSync(entryPath, 'utf8');
    const trackedBefore = [...readFileSync(trackedImage)];
    const before = world.head();
    const commits = world.commits();

    // 外部先推同一路径：本次 update 的 push 非快进、pull --rebase 必然冲突（且工作区因孤儿图
    // 本身不干净，pushWithRetry 会直接走只读远端确认 → 明确 conflict）。
    mkdirSync(join(other, 'content', 'case'), { recursive: true });
    writeFileSync(join(other, 'content', 'case', `${slug}.md`), 'theirs\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'theirs'], other);
    run(['push'], other);

    const second = draft(slug, 'update');
    second.fields.title = 'Mine';
    const result = await saveEntry(second, 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 409, code: 'push_conflict' });
    // HEAD / 提交 / 目标内容回到保存前。
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(readFileSync(entryPath, 'utf8')).toBe(entryBefore);
    // 已跟踪旧图与未跟踪孤儿图都被恢复。
    expect([...readFileSync(trackedImage)]).toEqual(trackedBefore);
    expect(readFileSync(orphanImage, 'utf8')).toBe('orphan\n');
    // 未跟踪孤儿图不因回滚被 Git 纳入：仍在 index 之外，只以未跟踪状态出现。
    expect(run(['ls-files', '--', `public/images/${slug}.jpg`], world.repo).trim()).toBe('');
    const dirty = world.dirty();
    expect(dirty).toContain(`?? public/images/${slug}.jpg`);
    expect(dirty).not.toContain(`${slug}.md`);
  });

  // 只读复核修复：pull --rebase 会先 checkout 对端提交再重放本次提交；本次保存删掉了 images
  // 目录里最后一个被跟踪图片时，重放删除会让目录变空、随后被 Git prune（Git 不跟踪目录）。
  // 回滚的 reset --mixed 只动 index，文件还原必须自己重建父目录：否则已跟踪 stale 图片与未跟踪
  // 孤儿图都会以 ENOENT 恢复失败，明确的 409 push_conflict 会升级成 500 rollback_failed。
  // 与上一条不同，这里目录里没有别的跟踪图片兜底，必须真的经过 rebase prune 再回滚。
  it('rebase 清掉 images 目录后回滚：目录被重建，已跟踪旧图与未跟踪孤儿图都恢复，仍是 409', async () => {
    const world = makeWorld();
    const slug = 'sample-empty-dir';

    // 目录里唯一的文件：本次 update 会把它当 stale 删除，重放删除后目录变空并被移除。
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);
    const trackedImage = join(world.roots.imagesRoot, `${slug}.png`);
    expect(existsSync(trackedImage)).toBe(true);

    // 外部修改同一条内容（对端仍保留该图片）：本次 update 的 push 非快进，pull --rebase
    // 会先 checkout 对端（图片还在）再重放本侧的删除，于是目录被清空并被 Git prune。
    const other = join(world.repo, '..', 'other');
    execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
    run(['config', 'user.email', 'other@example.com'], other);
    run(['config', 'user.name', 'other'], other);
    run(['config', 'commit.gpgsign', 'false'], other);
    writeFileSync(join(other, 'content', 'case', `${slug}.md`), 'theirs\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'theirs'], other);
    run(['push'], other);

    // 未跟踪孤儿图：从未 git add，与被删除的跟踪图片同目录，同样随保存被删除。
    const orphanImage = join(world.roots.imagesRoot, `${slug}.jpg`);
    writeFileSync(orphanImage, 'orphan\n', 'utf8');

    const entryPath = join(world.roots.contentRoot, 'case', `${slug}.md`);
    const entryBefore = readFileSync(entryPath, 'utf8');
    const trackedBefore = [...readFileSync(trackedImage)];
    const before = world.head();
    const commits = world.commits();

    const second = draft(slug, 'update');
    second.fields.title = 'Mine';
    const result = await saveEntry(second, 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 409, code: 'push_conflict' });
    // 目录被 rebase prune 过：回滚必须重建它，两个 stale 文件都按原字节放回。
    expect(existsSync(world.roots.imagesRoot)).toBe(true);
    expect([...readFileSync(trackedImage)]).toEqual(trackedBefore);
    expect(readFileSync(orphanImage, 'utf8')).toBe('orphan\n');
    // HEAD / 提交 / 目标内容回到保存前。
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(readFileSync(entryPath, 'utf8')).toBe(entryBefore);
    // 未跟踪孤儿图不因回滚被 Git 纳入；目标文件仍是正常跟踪状态，工作区除孤儿图外干净。
    expect(run(['ls-files', '--', `public/images/${slug}.jpg`], world.repo).trim()).toBe('');
    const dirty = world.dirty();
    expect(dirty).toContain(`?? public/images/${slug}.jpg`);
    expect(dirty).not.toContain(`${slug}.md`);
  });
});

// ITEM-5 评审 #3（F-17 后续收敛）：正文 / 图片的 rename 中断必须不留 .tmp，且写回层回滚仍要把
// HEAD、目标文件与调用方保存前的 index 还原到保存前状态。回滚成功后返回稳定的 500 write_failed，
// 不再把原子写异常冒泡成端点层裸 500；原始异常仍进日志（不静默吞掉）。
describe('saveEntry：atomic rename 失败（ITEM-5 R3 / F-17 后续）', () => {
  it('正文 rename 失败 → 500 write_failed，无 .md.tmp，无关 staged 保留，HEAD 不变', async () => {
    const world = makeWorld();
    const unrelated = stageUnrelated(world);
    const before = world.head();
    const commits = world.commits();
    const mdPath = join(world.roots.contentRoot, 'case', 'sample-rename-fail.md');
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    failRenameTo((destination) => destination === mdPath);
    try {
      const result = await saveEntry(draft('sample-rename-fail', 'create'), 'alice', world.roots);
      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      // 回滚成功不等于静默吞掉异常：原始异常与稳定错误码一起进日志。
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('rollback restored the previous state'),
        expect.objectContaining({ code: 'write_failed', error: expect.any(Error) }),
      );
    } finally {
      restoreRename();
      errorLog.mockRestore();
    }

    expect(existsSync(mdPath)).toBe(false);
    expect(existsSync(`${mdPath}.tmp`)).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toContain(`A  ${unrelated}`);
    expect(run(['diff', '--cached', '--name-only'], world.repo).trim()).toBe(unrelated);
  });

  it('图片 rename 失败（正文已写入）→ 500 write_failed，无 .png.tmp，正文回滚为原值，工作区干净', async () => {
    const world = makeWorld();
    await saveEntry(draft('sample-img-rename-fail', 'create'), 'alice', world.roots);
    const mdPath = join(world.roots.contentRoot, 'case', 'sample-img-rename-fail.md');
    const imagePath = join(world.roots.imagesRoot, 'sample-img-rename-fail.png');
    const beforeMd = readFileSync(mdPath, 'utf8');
    const before = world.head();
    const commits = world.commits();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    const subject = draft('sample-img-rename-fail', 'update', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([9, 8, 7]) },
    });
    subject.fields.imageAlt = 'A labelled diagram';

    // 第一次 atomic（正文）走真实 rename，第二次（图片）按目标路径失败。
    failRenameTo((destination) => destination === imagePath);
    try {
      const result = await saveEntry(subject, 'alice', world.roots);
      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
    } finally {
      restoreRename();
      errorLog.mockRestore();
    }

    expect(existsSync(`${mdPath}.tmp`)).toBe(false);
    expect(existsSync(`${imagePath}.tmp`)).toBe(false);
    expect(existsSync(imagePath)).toBe(false);
    expect(readFileSync(mdPath, 'utf8')).toBe(beforeMd);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });
});

// F-17 后续：规划阶段的读取失败（目标路径形态错误、图片 / help 目录读取失败）发生在任何产品写入
// 之前：必须返回稳定 500 write_failed，不能 reject 成框架级 500，也不能调用 rollback。
describe('saveEntry：规划阶段读取失败（F-17 后续）', () => {
  it('update 目标路径是目录（形态错误）→ 500 write_failed，不写盘、不 rollback', async () => {
    const world = makeWorld();
    const target = join(world.roots.contentRoot, 'case', 'sample-shape.md');
    mkdirSync(target);
    writeFileSync(join(target, 'keep.txt'), 'keep\n', 'utf8');
    run(['add', '.'], world.repo);
    run(['commit', '-m', 'commit a directory at the entry path'], world.repo);
    const before = world.head();
    const commits = world.commits();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-shape', 'update'), 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      // 尚无产品写入：reset --mixed 一次都不能被调用（调用了才说明错误地走了 rollback）。
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({ code: 'write_failed', context: 'restore-plan' }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(readFileSync(join(target, 'keep.txt'), 'utf8')).toBe('keep\n');
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });

  it('图片目录读取失败（ENOTDIR）→ 500 write_failed，无目标文件、不 rollback', async () => {
    const world = makeWorld();
    rmSync(world.roots.imagesRoot, { recursive: true, force: true });
    writeFileSync(world.roots.imagesRoot, 'images path is a regular file\n', 'utf8');
    run(['add', '.'], world.repo);
    run(['commit', '-m', 'images path is a file'], world.repo);
    const before = world.head();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-scan', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({ code: 'write_failed', context: 'stale-image-scan' }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-scan.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.dirty()).toBe('');
  });

  it('help 目录读取失败（ENOTDIR）→ 500 write_failed，无目标文件、不 rollback', async () => {
    const world = makeWorld();
    const helpPath = join(world.roots.contentRoot, 'help');
    rmSync(helpPath, { recursive: true, force: true });
    writeFileSync(helpPath, 'help path is a regular file\n', 'utf8');
    run(['add', '.'], world.repo);
    run(['commit', '-m', 'help path is a file'], world.repo);
    const before = world.head();
    const commits = world.commits();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    const help: SaveDraft = {
      kind: 'help',
      intent: 'create',
      fields: { title: 'Help title', slug: 'sample-help-scan', kind: 'help', order: 0 },
      blocks: { Answer: 'Press the button.' },
      image: null,
    };

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(help, 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({ code: 'write_failed', context: 'help-order-scan' }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(existsSync(join(helpPath, 'sample-help-scan.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });
});

// ITEM-5 评审 R5：旧清理逻辑把图片目录下任何 `<slug>.*` 都当成陈旧图片——
// `<slug>.json` / `<slug>.bak` 会被删除并提交，`<slug>.png` 目录会让 readFileSync 以 EISDIR 抛错。
// 清理必须只针对 `<slug>.<IMAGE_EXTENSIONS 内的小写扩展名>` 的普通文件。
describe('saveEntry：陈旧图片清理只限合法图片普通文件（ITEM-5 R5）', () => {
  function seedDecoyFile(world: World, name: string, content: string): string {
    const path = join(world.roots.imagesRoot, name);
    writeFileSync(path, content, 'utf8');
    return path;
  }

  function commitDecoys(world: World, message: string): void {
    run(['add', '.'], world.repo);
    run(['commit', '-m', message], world.repo);
  }

  it('create：<slug>.json / <slug>.bak 存在 → 保存成功，二者不被删除也不入本次提交', async () => {
    const world = makeWorld();
    const slug = 'sample-guarded';
    const json = seedDecoyFile(world, `${slug}.json`, '{"keep":true}\n');
    const bak = seedDecoyFile(world, `${slug}.bak`, 'backup\n');
    commitDecoys(world, 'decoy files');

    const result = await saveEntry(draft(slug, 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug });
    expect(existsSync(json)).toBe(true);
    expect(existsSync(bak)).toBe(true);
    expect(readFileSync(json, 'utf8')).toBe('{"keep":true}\n');
    expect(readFileSync(bak, 'utf8')).toBe('backup\n');
    expect(commitFiles(world)).toEqual([`content/case/${slug}.md`]);
    expect(world.dirty()).toBe('');
  });

  it('create：<slug>.png 目录与 <slug>.gif 符号链接存在 → 保存成功不抛错，二者原样保留', async () => {
    const world = makeWorld();
    const slug = 'sample-nonfile';
    const directory = join(world.roots.imagesRoot, `${slug}.png`);
    mkdirSync(directory);
    writeFileSync(join(directory, 'keep.txt'), 'keep\n', 'utf8');
    const target = join(world.repo, 'link-target.bin');
    writeFileSync(target, 'target\n', 'utf8');
    const link = join(world.roots.imagesRoot, `${slug}.gif`);
    symlinkSync(target, link);
    commitDecoys(world, 'non-file decoys');

    const result = await saveEntry(draft(slug, 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug });
    expect(readFileSync(join(directory, 'keep.txt'), 'utf8')).toBe('keep\n');
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readFileSync(target, 'utf8')).toBe('target\n');
    expect(commitFiles(world)).toEqual([`content/case/${slug}.md`]);
    expect(world.dirty()).toBe('');
  });

  it('update：不再引用图片 → 旧图片仍按原行为删除并进入本次提交', async () => {
    const world = makeWorld();
    const slug = 'sample-image-removed';
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    const result = await saveEntry(draft(slug, 'update'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'update', slug });
    expect(existsSync(join(world.roots.imagesRoot, `${slug}.png`))).toBe(false);
    expect(commitFiles(world).sort()).toEqual(
      [`content/case/${slug}.md`, `public/images/${slug}.png`].sort(),
    );
    expect(world.dirty()).toBe('');
  });

  // 阶段 1B：stale 图片可能从未被 Git 跟踪（上一次失败保存 / 手工遗留的孤儿图）。旧实现把它们
  // 也放进 `git add` 的 pathspec：`git add -- <已删除且未跟踪的路径>` 必失败，导致每次保存都 500。
  // 未跟踪孤儿图应随保存删除，但绝不进入提交；已跟踪旧图的删除仍进入提交。
  it('stale 图片混合（已跟踪旧图 + 未跟踪孤儿图）→ 保存成功，二者删除，只有已跟踪的进入提交', async () => {
    const world = makeWorld();
    const slug = 'sample-orphan-mix';
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    // 孤儿图从未 git add：模拟上一次失败保存 / 手工遗留的合法小写扩展名图片。
    const orphan = seedDecoyFile(world, `${slug}.jpg`, 'orphan\n');
    expect(world.dirty()).toContain('??');
    const commits = world.commits();

    const result = await saveEntry(draft(slug, 'update'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'update', slug });
    expect(existsSync(orphan)).toBe(false);
    expect(existsSync(join(world.roots.imagesRoot, `${slug}.png`))).toBe(false);
    expect(world.commits()).toBe(commits + 1);
    // 提交只含 md 与被跟踪 png 的删除：未跟踪孤儿图不进 pathspec。
    expect(commitFiles(world).sort()).toEqual(
      [`content/case/${slug}.md`, `public/images/${slug}.png`].sort(),
    );
    expect(world.dirty()).toBe('');
  });

  it('create：仅有未跟踪孤儿图 → 保存成功，孤儿图删除且不进提交', async () => {
    const world = makeWorld();
    const slug = 'sample-orphan-only';
    const orphan = seedDecoyFile(world, `${slug}.png`, 'orphan\n');
    const commits = world.commits();

    const result = await saveEntry(draft(slug, 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug });
    expect(existsSync(orphan)).toBe(false);
    expect(world.commits()).toBe(commits + 1);
    expect(commitFiles(world)).toEqual([`content/case/${slug}.md`]);
    expect(world.dirty()).toBe('');
  });
});

// ITEM-1 2.2 续：saveEntry 只在本次有上传时写图片文件；若客户端把已有图片名原样提交回来
//（没有上传），写回层必须校验该文件真实可用——否则保存会「成功」，而 loadRepository 的读取校验
// 会让包括编辑页在内的全站 500，管理员无法用 UI 修复。
describe('saveEntry：无上传时校验既存图片引用（ITEM-1 2.2 续）', () => {
  const slug = 'sample-ref-image';
  const imageName = `${slug}.png`;

  function referencing(intent: 'create' | 'update'): SaveDraft {
    const subject = draft(slug, intent);
    subject.fields.image = imageName;
    subject.fields.imageAlt = 'A labelled diagram';
    return subject;
  }

  it('引用不存在的图片且无上传 → 400 invalid_field field=image，不落盘、无提交、HEAD 不变、工作区干净', async () => {
    const world = makeWorld();
    const before = world.head();
    const commits = world.commits();

    const result = await saveEntry(referencing('create'), 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 400, code: 'invalid_field', field: 'image' });
    expect(existsSync(join(world.roots.contentRoot, 'case', `${slug}.md`))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });

  it('引用已存在的小图 → 保存成功且 image 保留（先上传保存一次，再只改标题保存）', async () => {
    const world = makeWorld();
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    const second = referencing('update');
    second.fields.title = 'Renamed';
    const result = await saveEntry(second, 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'update', slug });
    expect(existsSync(join(world.roots.imagesRoot, imageName))).toBe(true);
    const entry = loadRepository(world.roots.contentRoot).bySlug.get(slug);
    expect(entry?.image).toBe(imageName);
    expect(entry?.title).toBe('Renamed');
  });

  it('引用超过 1MB 的既存文件 → 400 invalid_field field=image，无提交', async () => {
    const world = makeWorld();
    const commits = world.commits();
    writeFileSync(join(world.roots.imagesRoot, imageName), new Uint8Array(IMAGE_MAX_BYTES + 1));

    const result = await saveEntry(referencing('create'), 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 400, code: 'invalid_field', field: 'image' });
    expect(existsSync(join(world.roots.contentRoot, 'case', `${slug}.md`))).toBe(false);
    expect(world.commits()).toBe(commits);
  });

  it('引用 0 字节的既存文件 → 400 invalid_field field=image，无提交', async () => {
    const world = makeWorld();
    const commits = world.commits();
    writeFileSync(join(world.roots.imagesRoot, imageName), new Uint8Array(0));

    const result = await saveEntry(referencing('create'), 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 400, code: 'invalid_field', field: 'image' });
    expect(existsSync(join(world.roots.contentRoot, 'case', `${slug}.md`))).toBe(false);
    expect(world.commits()).toBe(commits);
  });
});

// F-01：Git 不跟踪空目录，样例退役后的干净 checkout 里五个 kind 目录与 public/images 都不存在。
// 首次保存必须自己按需建目录，不能依赖样例文件 / .gitkeep / 调用方预先建目录。
describe('saveEntry：空仓库首次保存（F-01）', () => {
  function helpDraft(slug: string, order = 0): SaveDraft {
    return {
      kind: 'help',
      intent: 'create',
      fields: { title: 'How do I start?', slug, kind: 'help', order },
      blocks: { Answer: 'Press the button.' },
      image: null,
    };
  }

  it('缺失全部 kind 目录与 public/images：create help（无图）成功、可 load、进入提交并推送', async () => {
    const world = makeWorld({ scaffold: 'taxonomy' });
    expect(existsSync(join(world.roots.contentRoot, 'help'))).toBe(false);
    expect(existsSync(world.roots.imagesRoot)).toBe(false);

    const result = await saveEntry(helpDraft('sample-first-help'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug: 'sample-first-help' });
    expect(commitFiles(world)).toEqual(['content/help/sample-first-help.md']);
    expect(remoteFiles(world)).toContain('content/help/sample-first-help.md');
    const entry = loadRepository(world.roots.contentRoot).bySlug.get('sample-first-help');
    expect(entry?.kind).toBe('help');
    expect(entry?.order).toBe(0);
    expect(world.dirty()).toBe('');
  });

  it('连 content/ 都没有（无 sample、无 taxonomy）时也能创建第一条 help', async () => {
    const world = makeWorld({ scaffold: 'none' });
    expect(existsSync(world.roots.contentRoot)).toBe(false);

    const result = await saveEntry(helpDraft('sample-no-content'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug: 'sample-no-content' });
    expect(loadRepository(world.roots.contentRoot).bySlug.get('sample-no-content')?.order).toBe(0);
    expect(world.dirty()).toBe('');
  });

  it('缺失目录下 create case（无图）成功', async () => {
    const world = makeWorld({ scaffold: 'taxonomy' });

    const result = await saveEntry(draft('sample-first-case', 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug: 'sample-first-case' });
    expect(commitFiles(world)).toEqual(['content/case/sample-first-case.md']);
    expect(loadRepository(world.roots.contentRoot).bySlug.get('sample-first-case')?.kind).toBe(
      'case',
    );
    expect(world.dirty()).toBe('');
  });

  it('缺失目录下 create molecule（有图）：图片目录按需创建，内容与图片进入同一次提交', async () => {
    const world = makeWorld({ scaffold: 'taxonomy' });
    const subject: SaveDraft = {
      kind: 'molecule',
      intent: 'create',
      fields: {
        title: 'Glucose',
        slug: 'sample-first-molecule',
        kind: 'molecule',
        units: ['unit-placeholder'],
        level: 'BOTH',
        tags: ['ecology'],
        sources: [{ label: 'Oxford IB Biology 2023, p.311' }],
        exampleQ: { question: 'Why?', answer: 'Because.' },
        type: 'carb',
        functions: ['energy'],
        imageAlt: 'A labelled diagram',
      },
      blocks: { Definition: 'D', Diagram: 'G' },
      image: { fileName: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
    };

    const result = await saveEntry(subject, 'alice', world.roots);

    expect(result).toEqual({ ok: true, action: 'create', slug: 'sample-first-molecule' });
    expect([...readFileSync(join(world.roots.imagesRoot, 'sample-first-molecule.png'))]).toEqual([
      1, 2, 3,
    ]);
    expect(commitFiles(world).sort()).toEqual(
      ['content/molecule/sample-first-molecule.md', 'public/images/sample-first-molecule.png'].sort(),
    );
    const entry = loadRepository(world.roots.contentRoot).bySlug.get('sample-first-molecule');
    expect(entry?.image).toBe('sample-first-molecule.png');
    expect(entry?.imageAlt).toBe('A labelled diagram');
    expect(remoteFiles(world)).toContain('public/images/sample-first-molecule.png');
    expect(world.dirty()).toBe('');
  });

  it('缺失目录下 create case（有图），随后无上传的 update 仍引用同一张图片', async () => {
    const world = makeWorld({ scaffold: 'taxonomy' });
    const slug = 'sample-first-photo';
    const first = draft(slug, 'create', {
      image: { fileName: 'photo.png', bytes: new Uint8Array([7, 8]) },
    });
    first.fields.imageAlt = 'A labelled diagram';
    expect((await saveEntry(first, 'alice', world.roots)).ok).toBe(true);

    const second = draft(slug, 'update');
    second.fields.image = `${slug}.png`;
    second.fields.imageAlt = 'A labelled diagram';
    second.fields.title = 'Renamed';
    const result = await saveEntry(second, 'bob', world.roots);

    expect(result).toEqual({ ok: true, action: 'update', slug });
    expect(loadRepository(world.roots.contentRoot).bySlug.get(slug)?.title).toBe('Renamed');
    expect(world.dirty()).toBe('');
  });
});

// F-03：读取侧 loadRepository 要求 help.order 全仓唯一（重复即抛 ValidationError，全站页面 500）。
// 写侧必须在任何内容 / Git 副作用之前拒绝；update 保留自身原 order 不能被自己挡住。
describe('saveEntry：help.order 全局唯一（F-03）', () => {
  function helpDraft(
    slug: string,
    intent: 'create' | 'update',
    order: number,
    title = 'Help title',
  ): SaveDraft {
    return {
      kind: 'help',
      intent,
      fields: { title, slug, kind: 'help', order },
      blocks: { Answer: 'Press the button.' },
      image: null,
    };
  }

  it('duplicate create → 400 invalid_field field=order：无目标文件、HEAD 不变、无提交、无 push', async () => {
    const world = makeWorld();
    expect(
      (await saveEntry(helpDraft('sample-help-first', 'create', 0), 'alice', world.roots)).ok,
    ).toBe(true);

    const before = world.head();
    const commits = world.commits();

    const result = await saveEntry(
      helpDraft('sample-help-second', 'create', 0),
      'bob',
      world.roots,
    );

    expect(result).toEqual({ ok: false, status: 400, code: 'invalid_field', field: 'order' });
    expect(existsSync(join(world.roots.contentRoot, 'help', 'sample-help-second.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
    expect(remoteFiles(world)).not.toContain('content/help/sample-help-second.md');
  });

  it('duplicate update → 400 invalid_field field=order：原文件字节不变、HEAD 不变、无提交', async () => {
    const world = makeWorld();
    expect(
      (await saveEntry(helpDraft('sample-help-first', 'create', 0), 'alice', world.roots)).ok,
    ).toBe(true);
    expect(
      (await saveEntry(helpDraft('sample-help-second', 'create', 1), 'alice', world.roots)).ok,
    ).toBe(true);

    const second = join(world.roots.contentRoot, 'help', 'sample-help-second.md');
    const bytes = readFileSync(second);
    const before = world.head();
    const commits = world.commits();

    const result = await saveEntry(
      helpDraft('sample-help-second', 'update', 0, 'Renamed'),
      'bob',
      world.roots,
    );

    expect(result).toEqual({ ok: false, status: 400, code: 'invalid_field', field: 'order' });
    expect(readFileSync(second)).toEqual(bytes);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });

  it('update 保留自身原 order → 允许保存', async () => {
    const world = makeWorld();
    expect(
      (await saveEntry(helpDraft('sample-help-solo', 'create', 7), 'alice', world.roots)).ok,
    ).toBe(true);

    const result = await saveEntry(
      helpDraft('sample-help-solo', 'update', 7, 'Renamed'),
      'bob',
      world.roots,
    );

    expect(result).toEqual({ ok: true, action: 'update', slug: 'sample-help-solo' });
    expect(loadRepository(world.roots.contentRoot).bySlug.get('sample-help-solo')?.title).toBe(
      'Renamed',
    );
  });

  it('仓库里已经存在的 help（非本次写入）同样挡住同 order 的 create', async () => {
    const world = makeWorld();
    writeFileSync(
      join(world.roots.contentRoot, 'help', 'sample-existing.md'),
      [
        '---',
        'title: Existing',
        'slug: sample-existing',
        'kind: help',
        'author: tester',
        'updatedAt: 2026-09-18',
        'sample: true',
        'order: 2',
        '---',
        '',
        '## Answer',
        'Already here.',
        '',
      ].join('\n'),
      'utf8',
    );
    run(['add', '.'], world.repo);
    run(['commit', '-m', 'existing help'], world.repo);
    expect(loadRepository(world.roots.contentRoot).bySlug.get('sample-existing')?.order).toBe(2);

    const before = world.head();
    const result = await saveEntry(helpDraft('sample-help-clash', 'create', 2), 'bob', world.roots);

    expect(result).toEqual({ ok: false, status: 400, code: 'invalid_field', field: 'order' });
    expect(existsSync(join(world.roots.contentRoot, 'help', 'sample-help-clash.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.dirty()).toBe('');
  });

  it('拒绝后仓库仍可读；换一个未占用的 order 仍可创建', async () => {
    const world = makeWorld();
    expect(
      (await saveEntry(helpDraft('sample-help-first', 'create', 3), 'alice', world.roots)).ok,
    ).toBe(true);
    expect(
      (await saveEntry(helpDraft('sample-help-blocked', 'create', 3), 'bob', world.roots)).ok,
    ).toBe(false);

    expect(loadRepository(world.roots.contentRoot).entries.map((entry) => entry.order)).toEqual([3]);

    const created = await saveEntry(helpDraft('sample-help-next', 'create', 4), 'bob', world.roots);

    expect(created).toEqual({ ok: true, action: 'create', slug: 'sample-help-next' });
    expect(
      loadRepository(world.roots.contentRoot)
        .entries.map((entry) => entry.order)
        .sort(),
    ).toEqual([3, 4]);
  });
});

// F-09：读取侧 loadRepository 把「文件名 sample-* 且 frontmatter sample: true」当作有效样例，
// 总数不得超过 SAMPLE_MAX_COUNT。写回路径必须在任何文件 / Git 副作用之前用同一口径预检；
// update 自身是样例时不新增样例，不能被数量上限误拒。
function sampleEntrySource(slug: string, title: string): string {
  return [
    '---',
    `title: ${title}`,
    `slug: ${slug}`,
    'kind: case',
    'author: tester',
    'updatedAt: 2026-09-18',
    'sample: true',
    'units:',
    '  - unit-placeholder',
    'level: BOTH',
    'tags:',
    '  - ecology',
    'sources:',
    '  - label: Oxford IB Biology 2023, p.311',
    'exampleQ:',
    '  question: Why?',
    '  answer: Because.',
    '---',
    '',
    '## Definition',
    'D',
    '',
    '## Diagram',
    'G',
    '',
    '## Background',
    'B',
    '',
    '## Mechanism',
    'M',
    '',
    '## Evidence',
    'E',
    '',
  ].join('\n');
}

function seedSamples(world: World, count: number): string[] {
  const slugs: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const slug = `sample-seed-${index}`;
    writeFileSync(
      join(world.roots.contentRoot, 'case', `${slug}.md`),
      sampleEntrySource(slug, `Sample seed ${index}`),
      'utf8',
    );
    slugs.push(slug);
  }
  run(['add', '.'], world.repo);
  run(['commit', '-m', `seed ${count} samples`], world.repo);
  run(['push'], world.repo);
  return slugs;
}

describe('saveEntry：样例数量上限（F-09）', () => {
  it('已有 SAMPLE_MAX_COUNT 个样例 → create 第 11 个 400 sample_limit，文件 / HEAD / 提交 / 远端都不变', async () => {
    const world = makeWorld();
    seedSamples(world, SAMPLE_MAX_COUNT);
    expect(loadRepository(world.roots.contentRoot).samples).toHaveLength(SAMPLE_MAX_COUNT);

    const before = world.head();
    const commits = world.commits();
    const remoteBefore = remoteFiles(world);

    const result = await saveEntry(draft('sample-eleventh', 'create'), 'alice', world.roots);

    expect(result).toEqual({ ok: false, status: 400, code: 'sample_limit', field: 'sample' });
    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-eleventh.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
    expect(remoteFiles(world)).toEqual(remoteBefore);
    // 拒绝没有写出读取侧加载不了的仓库：仍然是 SAMPLE_MAX_COUNT 个样例。
    expect(loadRepository(world.roots.contentRoot).samples).toHaveLength(SAMPLE_MAX_COUNT);
  });

  it('update 自身是样例（总数保持上限）→ 允许保存，不被数量上限误拒', async () => {
    const world = makeWorld();
    const slugs = seedSamples(world, SAMPLE_MAX_COUNT);
    const target = slugs[slugs.length - 1] ?? '';
    const commits = world.commits();

    const next = draft(target, 'update');
    next.fields.title = 'Renamed sample';
    const result = await saveEntry(next, 'bob', world.roots);

    expect(result).toEqual({ ok: true, action: 'update', slug: target });
    expect(world.commits()).toBe(commits + 1);
    expect(run(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
      `content(case/${target}): update by bob`,
    );
    expect(loadRepository(world.roots.contentRoot).samples).toHaveLength(SAMPLE_MAX_COUNT);
    expect(world.dirty()).toBe('');
  });

  it('样例候选文件坏 frontmatter → 500 write_failed（fail closed），不落盘、不提交、HEAD 不变', async () => {
    const world = makeWorld();
    seedSamples(world, SAMPLE_MAX_COUNT);
    writeFileSync(join(world.roots.contentRoot, 'case', 'sample-broken.md'), 'not frontmatter\n', 'utf8');
    run(['add', '.'], world.repo);
    run(['commit', '-m', 'broken sample candidate'], world.repo);
    const before = world.head();
    const commits = world.commits();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const result = await saveEntry(draft('sample-eleventh', 'create'), 'alice', world.roots);

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({
          code: 'write_failed',
          context: 'sample-count',
          error: expect.any(Error),
        }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(existsSync(join(world.roots.contentRoot, 'case', 'sample-eleventh.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });

  it('样例计数目录读取失败（content/case 是普通文件）→ 500 write_failed，不落盘、不 rollback', async () => {
    const world = makeWorld();
    const casePath = join(world.roots.contentRoot, 'case');
    rmSync(casePath, { recursive: true, force: true });
    writeFileSync(casePath, 'case path is a regular file\n', 'utf8');
    run(['add', '.'], world.repo);
    run(['commit', '-m', 'case path is a file'], world.repo);
    const before = world.head();
    const commits = world.commits();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { result, resets } = await withFailingGitReset(() =>
        saveEntry(draft('sample-count-fail', 'create'), 'alice', world.roots),
      );

      expect(result).toEqual({ ok: false, status: 500, code: 'write_failed' });
      // 尚无任何产品写入：reset --mixed 一次都不能被调用。
      expect(resets).toBe(0);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('planning read failed'),
        expect.objectContaining({
          code: 'write_failed',
          context: 'sample-count',
          error: expect.any(Error),
        }),
      );
    } finally {
      errorLog.mockRestore();
    }

    expect(existsSync(join(casePath, 'sample-count-fail.md'))).toBe(false);
    expect(world.head()).toBe(before);
    expect(world.commits()).toBe(commits);
    expect(world.dirty()).toBe('');
  });
});
