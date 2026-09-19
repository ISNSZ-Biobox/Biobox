import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const READY_TIMEOUT_MS = 45_000;
const LOCK_FILE = join(ROOT, '.astro', 'dev.json');

let child: ChildProcess | null = null;
let port = 0;
let bootLog = '';

/**
 * Astro 7 不允许同一项目同时跑两个 dev server（`astro dev --force` 会去杀已有进程，
 * 那是开发者正在用的东西，测试绝不能这么做）。因此：发现已有实例就跳过，
 * 并明确打印原因，而不是静默通过。
 */
function runningDevServer(): { pid: number; url: string } | null {
  if (!existsSync(LOCK_FILE)) return null;
  try {
    const lock = JSON.parse(readFileSync(LOCK_FILE, 'utf8')) as { pid?: unknown; url?: unknown };
    if (typeof lock.pid !== 'number') return null;
    process.kill(lock.pid, 0); // 进程不存在会抛错
    return { pid: lock.pid, url: String(lock.url ?? '') };
  } catch {
    return null; // 锁文件过期或进程已退出
  }
}

const existing = runningDevServer();
if (existing !== null) {
  console.warn(
    [
      '',
      '[dev-exposure] 检测到本项目已有 dev server 在运行，跳过这套敏感路径安全测试。',
      `  正在运行：${existing.url}（pid ${existing.pid}）`,
      '  Astro 7 不允许同一项目起第二个 dev server，而本测试不会去杀你正在用的进程。',
      '  要跑这套测试，请先停掉 dev server（astro dev stop），再执行 npm test。',
      '',
    ].join('\n'),
  );
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const found = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => (found > 0 ? resolve(found) : reject(new Error('no free port'))));
    });
  });
}

/**
 * 子进程必须清掉 VITEST*：实测确认，Astro/Vite 一旦看到 VITEST=true 启动出来的 dev server
 * 根路径会返回 404（不可用），而 NODE_ENV=test / MODE=test 都不会。
 */
function spawnEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('VITEST')) env[key] = value;
  }
  return env;
}

interface Reply {
  status: number;
  body: string;
}

/** 用 node:http 直发原始 path —— fetch 会就地规范化 `..`，测不出路径遍历。 */
function request(path: string, host = '127.0.0.1', targetPort = port): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host, port: targetPort, path, method: 'GET', timeout: 10_000 },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('timeout', () => req.destroy(new Error(`timeout: ${path}`)));
    req.on('error', reject);
    req.end();
  });
}

async function waitForServer(): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const reply = await request('/');
      if (reply.status === 200) return;
      lastError = `GET / -> ${reply.status}`;
    } catch (error) {
      lastError = String(error);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(
    `dev server 未在 ${READY_TIMEOUT_MS}ms 内就绪（port=${port}，最后错误：${lastError}）。启动日志：\n${bootLog}`,
  );
}

async function waitForPortRelease(targetPort: number, timeoutMs = 15_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const open = await new Promise<boolean>((resolve) => {
      const probe = net.connect({ host: '127.0.0.1', port: targetPort }, () => {
        probe.destroy();
        resolve(true);
      });
      probe.on('error', () => resolve(false));
    });
    if (!open) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

/** data/ 下的实际文件由磁盘枚举，不写死文件名。 */
function actualDataFiles(): string[] {
  try {
    return readdirSync(join(ROOT, 'data')).filter((name) => !name.startsWith('.'));
  } catch {
    return [];
  }
}

const ROOT_FILES = [
  '/package.json',
  '/package-lock.json',
  '/tsconfig.json',
  '/tsconfig.node.json',
  '/astro.config.mjs',
  '/.gitignore',
];

const VARIANTS = [
  '/%64ata/users.json',
  '/data/%75sers.json',
  '/%2564ata/users.json',
  '/data/../data/users.json',
  '/../data/users.json',
  '/content/../data/users.json',
  '/%2e%2e/data/users.json',
  '/data/..%2fusers.json',
  '/data/users.json/',
  '//data/users.json',
  '/DATA/users.json',
  '/data/users.json?x=1',
];

const SENSITIVE_MARKERS = ['passwordHash', 'SESSION_SECRET', '$2b$'];

function expectBlocked(path: string, reply: Reply): void {
  expect(
    reply.status < 200 || reply.status >= 300,
    `${path} 返回了 ${reply.status}，敏感路径必须非 2xx`,
  ).toBe(true);
  for (const marker of SENSITIVE_MARKERS) {
    expect(reply.body.includes(marker), `${path} 的响应体出现了敏感串 ${marker}`).toBe(false);
  }
}

describe.skipIf(existing !== null)('dev server 不暴露项目文件', () => {
  beforeAll(async () => {
    port = await findFreePort();
    child = spawn('npm', ['run', 'dev', '--', '--port', String(port)], {
      cwd: ROOT,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: spawnEnv(),
    });
    child.stdout?.on('data', (chunk: Buffer) => (bootLog += chunk.toString()));
    child.stderr?.on('data', (chunk: Buffer) => (bootLog += chunk.toString()));
    await waitForServer();
  }, READY_TIMEOUT_MS + 30_000);

  afterAll(async () => {
    if (child?.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // 已经退出
      }
      await new Promise((r) => setTimeout(r, 1500));
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // 已经退出
      }
    }
    child = null;
    // 端口必须被回收，否则后续测试或开发会撞端口
    expect(await waitForPortRelease(port), `端口 ${port} 未被回收`).toBe(true);
  }, 40_000);

  describe('敏感路径封闭集合', () => {
    it('data/ 下每个实际文件都不可读，且响应体不含口令/密钥', async () => {
      const files = actualDataFiles();
      expect(files.length, 'data/ 下应有文件，否则本测试形同虚设').toBeGreaterThan(0);
      for (const name of files) {
        expectBlocked(`/data/${name}`, await request(`/data/${name}`));
      }
    }, 60_000);

    it('content/ 全部不可读（分类表、跳转表、内容源）', async () => {
      for (const path of [
        '/content/taxonomy.json',
        '/content/redirects.json',
        '/content/molecule/sample-phospholipid.md',
        '/content/case/sample-eutrophication.md',
        '/content/concept/sample-biodiversity.md',
      ]) {
        expectBlocked(path, await request(path));
      }
    }, 60_000);

    it('项目根文件与 .git / .env 不可读', async () => {
      for (const path of [...ROOT_FILES, '/.git/config', '/.env']) {
        expectBlocked(path, await request(path));
      }
    }, 60_000);

    it('URL 编码、路径遍历、大小写、尾斜杠、查询串变体均不可读', async () => {
      for (const path of VARIANTS) {
        expectBlocked(path, await request(path));
      }
    }, 60_000);
  });

  describe('合法能力未被破坏', () => {
    it('public/ 静态资源仍可访问', async () => {
      for (const path of ['/images/sample-phospholipid.png', '/fonts/inter.woff2']) {
        const reply = await request(path);
        expect(reply.status, `${path} 应仍可访问`).toBe(200);
      }
    }, 60_000);

    it('正常 SSR 路由仍可用', async () => {
      for (const path of ['/', '/all', '/molecules', '/concepts', '/search', '/support', '/units']) {
        expect((await request(path)).status, `${path} 应返回 200`).toBe(200);
      }
      const admin = await request('/admin');
      expect([301, 302, 303, 307, 308], '/admin 未登录应重定向').toContain(admin.status);
      expect((await request('/admin/login')).status, '/admin/login 应返回 200').toBe(200);
    }, 60_000);

    it('React 孤岛的水合依赖仍可加载', async () => {
      // 这几类路径一旦被误 deny，前端会静默崩坏：孤岛不水合、联想失效。
      const search = await request('/search');
      expect(search.status).toBe(200);
      expect(search.body, '/search 应渲染出孤岛占位').toContain('astro-island');

      for (const path of [
        '/src/components/SearchBox.tsx',
        '/src/layouts/Base.astro',
        '/src/styles/global.css',
        '/@vite/client',
      ]) {
        expect((await request(path)).status, `${path} 必须仍由 dev server 提供`).toBe(200);
      }
    }, 60_000);

    it('不再监听局域网地址', async () => {
      const addresses = Object.values(networkInterfaces())
        .flat()
        .filter((info): info is NonNullable<typeof info> => Boolean(info))
        .filter((info) => info.family === 'IPv4' && !info.internal)
        .map((info) => info.address);

      const reachable: string[] = [];
      for (const address of addresses) {
        try {
          const reply = await request('/', address);
          if (reply.status >= 200 && reply.status < 400) reachable.push(address);
        } catch {
          // 连不上正是期望结果
        }
      }
      expect(reachable, `dev server 不应在局域网地址上可达：${reachable.join(', ')}`).toEqual([]);
      expect(bootLog, '启动日志不应出现 Network 监听地址').not.toMatch(/Network\s+http:\/\//);
    }, 60_000);
  });

  describe('内容读取协议未被影响', () => {
    it('依赖 content/ 与 data/ 的页面仍渲染出真实数据', async () => {
      const detail = await request('/case-studies/sample-eutrophication');
      expect(detail.status).toBe(200);
      expect(detail.body).toContain('Eutrophication');

      const login = await request('/admin/login');
      expect(login.status).toBe(200);
      expect(login.body, '登录页不该把口令哈希吐出来').not.toContain('passwordHash');
    }, 60_000);
  });
});

describe('前提校验（不依赖 dev server）', () => {
  it('data/users.json 存在于磁盘且含口令哈希——证明上面的"不可读"不是文件不存在', () => {
    const raw = readFileSync(join(ROOT, 'data', 'users.json'), 'utf8');
    expect(raw).toContain('passwordHash');
  });
});
