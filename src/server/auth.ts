import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import bcrypt from 'bcryptjs';
import { parse as parseYaml } from 'yaml';
import { writeFileAtomic } from './atomic.ts';

export const BCRYPT_COST = 10;
export const SESSION_TTL_DAYS = 7;
export const MAX_LOGIN_FAILURES = 5;
export const LOCK_MINUTES = 15;
export const USERNAME_PATTERN = /^[a-z0-9_-]{3,32}$/;
export const MIN_PASSWORD_LENGTH = 10;

export interface User {
  username: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
}

export interface Session {
  tokenHash: string;
  username: string;
  csrfToken: string | null;
  createdAt: string;
  expiresAt: string;
}

export class AuthError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}

function usersPath(dataDir: string): string {
  return join(dataDir, 'users.json');
}

function sessionsPath(dataDir: string): string {
  return join(dataDir, 'sessions.json');
}

function readJsonArray(path: string, label: string): unknown[] {
  if (!existsSync(path)) return [];
  let parsed: unknown;
  try {
    parsed = parseYaml(readFileSync(path, 'utf8'), { uniqueKeys: true });
  } catch (error) {
    throw new AuthError('parse_failed', `${path}: ${label} 解析失败：${(error as Error).message}`);
  }
  if (parsed === null || parsed === undefined) return [];
  if (!Array.isArray(parsed)) {
    throw new AuthError('parse_failed', `${path}: ${label} 必须是数组`);
  }
  return parsed;
}

export function readUsers(dataDir: string): User[] {
  return readJsonArray(usersPath(dataDir), 'users.json').map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new AuthError('parse_failed', `users.json[${index}] 必须是对象`);
    }
    const record = item as Record<string, unknown>;
    for (const field of ['username', 'displayName', 'passwordHash', 'createdAt']) {
      if (typeof record[field] !== 'string' || (record[field] as string) === '') {
        throw new AuthError('parse_failed', `users.json[${index}].${field} 必须是非空字符串`);
      }
    }
    return record as unknown as User;
  });
}

export function writeUsers(dataDir: string, users: User[]): void {
  mkdirSync(dataDir, { recursive: true });
  writeFileAtomic(usersPath(dataDir), `${JSON.stringify(users, null, 2)}\n`);
}

export function readSessions(dataDir: string): Session[] {
  return readJsonArray(sessionsPath(dataDir), 'sessions.json').map((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new AuthError('parse_failed', `sessions.json[${index}] 必须是对象`);
    }
    const record = item as Record<string, unknown>;
    for (const field of ['tokenHash', 'username', 'createdAt', 'expiresAt']) {
      if (typeof record[field] !== 'string' || (record[field] as string) === '') {
        throw new AuthError('parse_failed', `sessions.json[${index}].${field} 必须是非空字符串`);
      }
    }
    // csrfToken 是后加的字段：旧会话文件里没有它，此时读成 null（校验时按失败关闭处理），
    // 而不是让整份会话文件解析失败把所有人踹下线。
    const csrfToken = record.csrfToken;
    return {
      ...record,
      csrfToken: typeof csrfToken === 'string' && csrfToken !== '' ? csrfToken : null,
    } as unknown as Session;
  });
}

export function writeSessions(dataDir: string, sessions: Session[]): void {
  mkdirSync(dataDir, { recursive: true });
  writeFileAtomic(sessionsPath(dataDir), `${JSON.stringify(sessions, null, 2)}\n`);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(days: number, from = new Date()): string {
  const next = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
  return next.toISOString();
}

export function purgeExpiredSessions(dataDir: string, now = new Date()): number {
  const sessions = readSessions(dataDir);
  const kept = sessions.filter((session) => new Date(session.expiresAt).getTime() > now.getTime());
  if (kept.length !== sessions.length) writeSessions(dataDir, kept);
  return sessions.length - kept.length;
}

export function createSession(dataDir: string, username: string, now = new Date()): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString('hex');
  const expiresAt = addDaysIso(SESSION_TTL_DAYS, now);
  const sessions = readSessions(dataDir).filter((session) => session.username !== username || new Date(session.expiresAt) > now);
  sessions.push({
    tokenHash: hashToken(token),
    username,
    csrfToken: randomBytes(32).toString('hex'),
    createdAt: now.toISOString(),
    expiresAt,
  });
  writeSessions(dataDir, sessions);
  return { token, expiresAt };
}

export function findSession(dataDir: string, token: string, now = new Date()): Session | null {
  if (token === '') return null;
  const wanted = hashToken(token);
  const session = readSessions(dataDir).find((item) => item.tokenHash === wanted);
  if (session === undefined) return null;
  if (new Date(session.expiresAt).getTime() <= now.getTime()) return null;
  return session;
}

export function deleteSession(dataDir: string, token: string): boolean {
  const wanted = hashToken(token);
  const sessions = readSessions(dataDir);
  const kept = sessions.filter((session) => session.tokenHash !== wanted);
  if (kept.length === sessions.length) return false;
  writeSessions(dataDir, kept);
  return true;
}

export async function hashPassword(password: string, cost = BCRYPT_COST): Promise<string> {
  return bcrypt.hash(password, cost);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export function assertPassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthError('weak_password', `密码至少 ${MIN_PASSWORD_LENGTH} 位`);
  }
}

export function assertUsername(username: string): void {
  if (!USERNAME_PATTERN.test(username)) {
    throw new AuthError('bad_username', '用户名必须是小写字母/数字/下划线/连字符，长度 3–32');
  }
}

export async function addUser(
  dataDir: string,
  username: string,
  password: string,
  displayName: string,
): Promise<User> {
  assertUsername(username);
  assertPassword(password);
  const users = readUsers(dataDir);
  if (users.some((user) => user.username === username)) {
    throw new AuthError('user_exists', `用户名 ${username} 已存在（改密码请用 --reset）`);
  }
  const user: User = {
    username,
    displayName: displayName === '' ? username : displayName,
    passwordHash: await hashPassword(password),
    createdAt: today(),
  };
  writeUsers(dataDir, [...users, user]);
  return user;
}

// F-14：重置密码后只吊销该 username 的会话，其他账号的登录态不受影响。
export function deleteUserSessions(dataDir: string, username: string): number {
  const sessions = readSessions(dataDir);
  const kept = sessions.filter((session) => session.username !== username);
  if (kept.length === sessions.length) return 0;
  writeSessions(dataDir, kept);
  return sessions.length - kept.length;
}

export async function resetPassword(dataDir: string, username: string, password: string): Promise<User> {
  assertPassword(password);
  const users = readUsers(dataDir);
  const index = users.findIndex((user) => user.username === username);
  if (index === -1) throw new AuthError('user_missing', `用户名 ${username} 不存在`);
  const existing = users[index] as User;
  const updated: User = { ...existing, passwordHash: await hashPassword(password) };
  const next = [...users];
  next[index] = updated;
  writeUsers(dataDir, next);
  // F-14：密码重置即吊销该账号所有会话，让被复制/遗忘的 cookie 立刻失效。
  deleteUserSessions(dataDir, username);
  return updated;
}

export const ATTEMPTS_MAX_ENTRIES = 1000;

interface Attempt {
  failures: number;
  lockedUntil: number;
  updatedAt: number;
}

const attempts = new Map<string, Attempt>();

const ATTEMPT_WINDOW_MS = LOCK_MINUTES * 60 * 1000;

// F-15：单进程模型的限流仍按 username 计 5 次 / 15 分钟，但记录必须有生命周期：
// 窗口过期即淘汰，条目数封顶，未知用户名不能把 Map 撑成无限增长。
function pruneAttempts(nowMs: number): void {
  for (const [username, attempt] of attempts) {
    const lockExpired = attempt.lockedUntil <= nowMs;
    const windowExpired = nowMs - attempt.updatedAt >= ATTEMPT_WINDOW_MS;
    if (lockExpired && windowExpired) attempts.delete(username);
  }
}

function evictOldestAttempt(): void {
  let oldest: string | null = null;
  let oldestAt = Number.POSITIVE_INFINITY;
  for (const [username, attempt] of attempts) {
    if (attempt.updatedAt < oldestAt) {
      oldestAt = attempt.updatedAt;
      oldest = username;
    }
  }
  if (oldest !== null) attempts.delete(oldest);
}

export function attemptsCount(): number {
  return attempts.size;
}

export function isLocked(username: string, now = new Date()): boolean {
  const nowMs = now.getTime();
  pruneAttempts(nowMs);
  const attempt = attempts.get(username);
  if (attempt === undefined) return false;
  return attempt.lockedUntil > nowMs;
}

export function registerFailure(username: string, now = new Date()): void {
  const nowMs = now.getTime();
  pruneAttempts(nowMs);

  const existing = attempts.get(username);
  const expired =
    existing !== undefined &&
    nowMs - existing.updatedAt >= ATTEMPT_WINDOW_MS &&
    existing.lockedUntil <= nowMs;
  const attempt =
    expired || existing === undefined
      ? { failures: 0, lockedUntil: 0, updatedAt: nowMs }
      : existing;

  attempt.failures += 1;
  attempt.updatedAt = nowMs;
  if (attempt.failures >= MAX_LOGIN_FAILURES) {
    attempt.lockedUntil = nowMs + ATTEMPT_WINDOW_MS;
    attempt.failures = 0;
  }
  if (!attempts.has(username) && attempts.size >= ATTEMPTS_MAX_ENTRIES) evictOldestAttempt();
  attempts.set(username, attempt);
}

export function clearFailures(username: string): void {
  attempts.delete(username);
}

export function resetAttempts(): void {
  attempts.clear();
}

export async function authenticate(dataDir: string, username: string, password: string): Promise<User | null> {
  if (isLocked(username)) return null;

  const user = readUsers(dataDir).find((item) => item.username === username);
  if (user === undefined) {
    registerFailure(username);
    return null;
  }
  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) {
    registerFailure(username);
    return null;
  }
  clearFailures(username);
  return user;
}
