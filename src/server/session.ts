import type { AstroCookies } from 'astro';
import { deleteSession, findSession, type Session } from './auth.ts';

export const SESSION_COOKIE = 'biobox_session';
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'biobox-admin';
export const DATA_DIR = 'data';

export function isLocalHost(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
}

export function readToken(cookies: AstroCookies): string {
  return cookies.get(SESSION_COOKIE)?.value ?? '';
}

export function currentSession(cookies: AstroCookies, dataDir = DATA_DIR): Session | null {
  const token = readToken(cookies);
  const session = findSession(dataDir, token);
  if (session === null) return null;

  // F-11：旧 session 文件没有 csrfToken 字段（读取时归一为 null），表单 CSRF 永远无法通过，
  // 会形成「能读后台但不能保存/登出/换账号」的死锁。这里统一主动失效并清 cookie，让用户回到
  // 登录页。CSRF 不降级：本函数返回 null 后所有入口都按未登录处理，hasCsrfField 仍要求非空 token。
  if (session.csrfToken === null) {
    deleteSession(dataDir, token);
    clearSessionCookie(cookies);
    return null;
  }

  return session;
}

export function setSessionCookie(cookies: AstroCookies, token: string, url: URL, expiresAt: string): void {
  cookies.set(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: !isLocalHost(url),
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(cookies: AstroCookies): void {
  cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function hasCsrfHeader(request: Request): boolean {
  return request.headers.get(CSRF_HEADER) === CSRF_VALUE;
}

// 表单这条路必须绑定会话：校验的是本会话创建时生成的随机 token，而不是任何公开常量。
// CSRF_VALUE 只用于请求头那条路——跨源表单设不了自定义头，跨源 fetch 设它会触发预检而被拦，
// 所以「请求头等于常量」本身就是有效防御；把它抄进表单字段才使它失效。
export function hasCsrfField(form: FormData | null, session: Session | null): boolean {
  if (form === null || session === null) return false;
  const submitted = form.get('_csrf');
  return (
    typeof submitted === 'string' &&
    submitted !== '' &&
    session.csrfToken !== null &&
    submitted === session.csrfToken
  );
}

export function jsonBadRequest(code: string): Response {
  return new Response(JSON.stringify({ ok: false, code }), {
    status: 400,
    headers: { 'content-type': 'application/json' },
  });
}

export function jsonUnauthorized(): Response {
  return new Response(JSON.stringify({ ok: false, code: 'unauthenticated' }), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  });
}

// F-13：应用层有界请求体。Content-Length 可信时优先用它拒绝；缺省/不可信时按流计数，
// 超过上限立即停止读取并返回稳定 413，避免先把整个 multipart/login body 读进内存。
// login 表单只有两个短字段；save 表单在 1MB 图片业务上限之外还带文本 payload，留足余量。
export const MAX_LOGIN_BODY_BYTES = 64 * 1024;
export const MAX_SAVE_BODY_BYTES = 4 * 1024 * 1024;

export type BoundedFormResult =
  | { ok: true; form: FormData }
  | { ok: false; reason: 'too_large' | 'invalid' };

export function jsonPayloadTooLarge(): Response {
  return new Response(JSON.stringify({ ok: false, code: 'payload_too_large' }), {
    status: 413,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export async function readFormDataWithinLimit(
  request: Request,
  limitBytes: number,
): Promise<BoundedFormResult> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    const size = Number(declared);
    // 声明超限，或声明的值不是合法字节数（无法判断）时，直接失败关闭。
    if (!Number.isFinite(size) || size < 0 || size > limitBytes) {
      return { ok: false, reason: 'too_large' };
    }
  }

  const body = request.body;
  if (body === null) {
    // 没有可读流时无法独立计数，只能退回框架解析（适配器的 bodySizeLimit 仍是兜底）。
    try {
      return { ok: true, form: await request.formData() };
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limitBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: 'too_large' };
      }
      chunks.push(value);
    }
  } catch {
    // 读取阶段失败（连接中断，或适配器 bodySizeLimit 抛错）：无法判断大小，按稳定 413 处理。
    await reader.cancel().catch(() => {});
    return { ok: false, reason: 'too_large' };
  }

  if (total === 0) return { ok: true, form: new FormData() };

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const contentType = request.headers.get('content-type');
  const headers = new Headers();
  if (contentType !== null) headers.set('content-type', contentType);
  try {
    return { ok: true, form: await new Response(bytes, { headers }).formData() };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}
