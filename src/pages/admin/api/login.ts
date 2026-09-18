import type { APIRoute } from 'astro';
import { authenticate, createSession, isLocked, purgeExpiredSessions } from '../../../server/auth.ts';
import { DATA_DIR, setSessionCookie } from '../../../server/session.ts';

export const POST: APIRoute = async ({ request, cookies, url }) => {
  purgeExpiredSessions(DATA_DIR);

  const form = await request.formData();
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
