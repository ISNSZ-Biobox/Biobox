import type { APIRoute } from 'astro';
import { deleteSession } from '../../../server/auth.ts';
import {
  CSRF_VALUE,
  DATA_DIR,
  clearSessionCookie,
  currentSession,
  hasCsrfField,
  hasCsrfHeader,
  jsonBadRequest,
  jsonUnauthorized,
  readToken,
} from '../../../server/session.ts';

export const POST: APIRoute = async ({ request, cookies }) => {
  const session = currentSession(cookies);
  if (session === null) return jsonUnauthorized();

  const form = await request.formData().catch(() => null);
  if (!hasCsrfHeader(request) && !hasCsrfField(form, session)) {
    return jsonBadRequest('missing_csrf');
  }

  deleteSession(DATA_DIR, readToken(cookies));
  clearSessionCookie(cookies);

  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  if (wantsJson) {
    return new Response(JSON.stringify({ ok: true, csrf: CSRF_VALUE }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  return new Response(null, { status: 303, headers: { location: '/admin/login', 'cache-control': 'no-store' } });
};
