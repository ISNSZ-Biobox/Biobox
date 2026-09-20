import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ATTEMPTS_MAX_ENTRIES,
  BCRYPT_COST,
  LOCK_MINUTES,
  MAX_LOGIN_FAILURES,
  SESSION_TTL_DAYS,
  addUser,
  attemptsCount,
  authenticate,
  createSession,
  deleteSession,
  deleteUserSessions,
  findSession,
  hashPassword,
  hashToken,
  isLocked,
  purgeExpiredSessions,
  readSessions,
  readUsers,
  registerFailure,
  resetAttempts,
  resetPassword,
  writeUsers,
} from '../../src/server/auth.ts';

const PASSWORD = 'long-enough-password';

function dataDir(): string {
  return mkdtempSync(join(tmpdir(), 'biobox-auth-'));
}

beforeEach(() => {
  resetAttempts();
});

describe('账号文件（DEC-6）', () => {
  it('创建账号：写入 bcrypt hash，文件里没有明文', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, 'David');

    const raw = readFileSync(join(dir, 'users.json'), 'utf8');
    expect(raw).not.toContain(PASSWORD);
    expect(raw).toContain('passwordHash');

    const users = readUsers(dir);
    expect(users).toHaveLength(1);
    expect(users[0]?.username).toBe('david');
    expect(users[0]?.passwordHash.startsWith('$2')).toBe(true);
  });

  it('默认 bcrypt cost 不低于 10', async () => {
    expect(BCRYPT_COST).toBeGreaterThanOrEqual(10);
    const hash = await hashPassword('another-long-password');
    const rounds = Number(hash.split('$')[2]);
    expect(rounds).toBeGreaterThanOrEqual(10);
  });

  it.each([
    ['太短', 'ab'],
    ['含大写', 'David01'],
    ['含空格', 'david 01'],
    ['太长', 'a'.repeat(33)],
  ])('用户名 %s 被拒', async (_name, username) => {
    await expect(addUser(dataDir(), username, PASSWORD, '')).rejects.toThrow();
  });

  it('密码短于 10 位被拒', async () => {
    await expect(addUser(dataDir(), 'david', 'short', '')).rejects.toThrow();
  });

  it('重复用户名被拒（提示用 --reset）', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    await expect(addUser(dir, 'david', PASSWORD, '')).rejects.toThrow(/--reset/);
  });

  it('--reset 覆盖密码且不新增账号', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    await resetPassword(dir, 'david', 'a-different-password');

    expect(readUsers(dir)).toHaveLength(1);
    expect(await authenticate(dir, 'david', 'a-different-password')).not.toBeNull();
    expect(await authenticate(dir, 'david', PASSWORD)).toBeNull();
  });

  it('重置密码会吊销该 username 的全部会话，其他账号不受影响（F-14）', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    await addUser(dir, 'erin', PASSWORD, '');
    const davidTokens = [createSession(dir, 'david').token, createSession(dir, 'david').token];
    const erinToken = createSession(dir, 'erin').token;

    await resetPassword(dir, 'david', 'a-different-password');

    for (const token of davidTokens) expect(findSession(dir, token)).toBeNull();
    expect(findSession(dir, erinToken)?.username).toBe('erin');
    expect(await authenticate(dir, 'david', 'a-different-password')).not.toBeNull();
  });

  it('deleteUserSessions 只删除目标账号的会话', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    await addUser(dir, 'erin', PASSWORD, '');
    const davidTokens = [createSession(dir, 'david').token, createSession(dir, 'david').token];
    const erinToken = createSession(dir, 'erin').token;

    expect(deleteUserSessions(dir, 'david')).toBe(2);
    expect(readSessions(dir)).toHaveLength(1);
    for (const token of davidTokens) expect(findSession(dir, token)).toBeNull();
    expect(findSession(dir, erinToken)?.username).toBe('erin');
    expect(deleteUserSessions(dir, 'david')).toBe(0);
  });

  it('users.json 解析失败时明确报错', () => {
    const dir = dataDir();
    writeUsers(dir, []);
    writeFileSync(join(dir, 'users.json'), '{ not json', 'utf8');
    expect(() => readUsers(dir)).toThrow(/解析失败/);
  });
});

describe('登录校验', () => {
  it('密码正确返回用户，错误返回 null', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, 'David');
    expect(await authenticate(dir, 'david', PASSWORD)).not.toBeNull();
    expect(await authenticate(dir, 'david', 'wrong-password-x')).toBeNull();
    expect(await authenticate(dir, 'nobody', PASSWORD)).toBeNull();
  });

  it('连续 5 次失败后锁定 15 分钟，正确密码也被拒', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    for (let i = 0; i < MAX_LOGIN_FAILURES; i += 1) {
      expect(await authenticate(dir, 'david', 'wrong-password-x')).toBeNull();
    }
    expect(isLocked('david')).toBe(true);
    expect(await authenticate(dir, 'david', PASSWORD)).toBeNull();
  });

  it('锁定期过后可以再次登录', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    for (let i = 0; i < MAX_LOGIN_FAILURES; i += 1) await authenticate(dir, 'david', 'nope-nope-nope');
    const later = new Date(Date.now() + 16 * 60 * 1000);
    expect(isLocked('david', later)).toBe(false);
  });
});

describe('登录限流：记录过期与容量（F-15）', () => {
  it('失败窗口过期后计数从头开始，仍保留 5 次 / 15 分钟语义', () => {
    const t0 = new Date();
    for (let i = 0; i < MAX_LOGIN_FAILURES - 1; i += 1) registerFailure('david', t0);
    expect(isLocked('david', t0)).toBe(false);

    const after = new Date(t0.getTime() + (LOCK_MINUTES + 1) * 60 * 1000);
    registerFailure('david', after);
    for (let i = 0; i < MAX_LOGIN_FAILURES - 2; i += 1) registerFailure('david', after);
    expect(isLocked('david', after)).toBe(false);

    registerFailure('david', after);
    expect(isLocked('david', after)).toBe(true);
  });

  it('过期记录会被清理，不会在进程里永久累积', () => {
    registerFailure('david', new Date(0));
    expect(attemptsCount()).toBe(1);

    expect(isLocked('david', new Date((LOCK_MINUTES + 1) * 60 * 1000))).toBe(false);
    expect(attemptsCount()).toBe(0);
  });

  it('attempts 有容量上限，最旧的记录被淘汰', () => {
    const base = new Date();
    const victim = 'aa-victim';
    for (let i = 0; i < MAX_LOGIN_FAILURES - 1; i += 1) {
      registerFailure(victim, new Date(base.getTime() + i));
    }
    for (let i = 0; i < ATTEMPTS_MAX_ENTRIES; i += 1) {
      registerFailure(`filler-${i}`, new Date(base.getTime() + 1000 + i));
    }
    expect(attemptsCount()).toBeLessThanOrEqual(ATTEMPTS_MAX_ENTRIES);

    const later = new Date(base.getTime() + 100_000);
    registerFailure(victim, later);
    expect(isLocked(victim, later)).toBe(false);
  });

  it('成功登录清空计数：之后仍需完整 5 次失败才会锁定', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    for (let i = 0; i < MAX_LOGIN_FAILURES - 1; i += 1) {
      await authenticate(dir, 'david', 'wrong-password-x');
    }
    expect(await authenticate(dir, 'david', PASSWORD)).not.toBeNull();
    expect(isLocked('david')).toBe(false);

    for (let i = 0; i < MAX_LOGIN_FAILURES - 1; i += 1) {
      await authenticate(dir, 'david', 'wrong-password-x');
    }
    expect(isLocked('david')).toBe(false);
  });
});

describe('会话（DEC-6）', () => {
  it('创建会话：文件里只有 token 的 hash，不含明文令牌', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    const { token, expiresAt } = createSession(dir, 'david');

    const raw = readFileSync(join(dir, 'sessions.json'), 'utf8');
    expect(raw).not.toContain(token);
    expect(raw).toContain(hashToken(token));

    const days = (new Date(expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(Math.round(days)).toBe(SESSION_TTL_DAYS);
  });

  it('重启进程（重新读盘）后会话仍有效', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    const { token } = createSession(dir, 'david');
    expect(findSession(dir, token)?.username).toBe('david');
  });

  it('不存在的令牌返回 null；空令牌返回 null', async () => {
    const dir = dataDir();
    expect(findSession(dir, 'deadbeef')).toBeNull();
    expect(findSession(dir, '')).toBeNull();
  });

  it('过期会话不再有效，且启动清理会移除它', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    const past = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const { token } = createSession(dir, 'david', past);

    expect(findSession(dir, token)).toBeNull();
    expect(purgeExpiredSessions(dir)).toBe(1);
    expect(readSessions(dir)).toHaveLength(0);
  });

  it('登出删除条目，旧令牌立即失效', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    const { token } = createSession(dir, 'david');

    expect(deleteSession(dir, token)).toBe(true);
    expect(findSession(dir, token)).toBeNull();
    expect(deleteSession(dir, token)).toBe(false);
  });

  // 特征化测试（characterization test），不是回归修复：
  // 结论是「读改写之间没有 await，同步 I/O 使临界区不可被打断」，故当前实现无丢失更新。
  // 它真正的价值是——将来若有人把 sessions 的写入改成异步，这里会立刻变红。
  it('并发登录都不会丢会话：读改写临界区不被 await 打断', async () => {
    const dir = dataDir();
    const names = Array.from({ length: 8 }, (_, i) => `user${i}`);
    for (const name of names) await addUser(dir, name, PASSWORD, '');

    // 复刻 login 路由的真实结构：purge（同步）→ await authenticate（让出）→ createSession（同步）
    const login = async (username: string): Promise<string> => {
      purgeExpiredSessions(dir);
      await authenticate(dir, username, PASSWORD);
      return createSession(dir, username).token;
    };

    const tokens = await Promise.all(names.map((name) => login(name)));

    expect(readSessions(dir)).toHaveLength(names.length);
    for (const token of tokens) expect(findSession(dir, token)).not.toBeNull();
  });

  it('并发登出与登录互不覆盖', async () => {
    const dir = dataDir();
    await addUser(dir, 'david', PASSWORD, '');
    await addUser(dir, 'erin', PASSWORD, '');
    const first = createSession(dir, 'david').token;

    await Promise.all([
      Promise.resolve().then(() => deleteSession(dir, first)),
      Promise.resolve().then(() => createSession(dir, 'erin')),
    ]);

    expect(findSession(dir, first)).toBeNull();
    expect(readSessions(dir)).toHaveLength(1);
  });
});
