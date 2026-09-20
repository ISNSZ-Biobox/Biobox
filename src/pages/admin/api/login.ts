import type { APIRoute } from 'astro';
import { authenticate, createSession, isLocked, purgeExpiredSessions } from '../../../server/auth.ts';
import {
  DATA_DIR,
  MAX_LOGIN_BODY_BYTES,
  jsonBadRequest,
  jsonPayloadTooLarge,
  readFormDataWithinLimit,
  setSessionCookie,
} from '../../../server/session.ts';

export const POST: APIRoute = async ({ request, cookies, url }) => {
  purgeExpiredSessions(DATA_DIR);

  // F-13：在解析 FormData 与进入限流之前先做有界 body 检查，避免超大登录请求在解析阶段占满内存。
  const bounded = await readFormDataWithinLimit(request, MAX_LOGIN_BODY_BYTES);
  if (!bounded.ok) {
    return bounded.reason === 'too_large' ? jsonPayloadTooLarge() : jsonBadRequest('invalid_request');
  }
  const form = bounded.form;
  const username = String(form.get('username') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');

  const back = (reason: string): Response =>
    new Response(null, {
      status: 303,
      headers: { location: `/admin/login?error=${reason}`, 'cache-control': 'no-store' },
    });

  if (username === '' || password === '') return back('missing');
  if (isLocked(username)) return back('locked');

  const user = await authenticate(DATA_DIR, username, password);
  if (user === null) return back(isLocked(username) ? 'locked' : 'bad');

  const { token, expiresAt } = createSession(DATA_DIR, user.username);
  setSessionCookie(cookies, token, url, expiresAt);

  return new Response(null, { status: 303, headers: { location: '/admin', 'cache-control': 'no-store' } });
};
