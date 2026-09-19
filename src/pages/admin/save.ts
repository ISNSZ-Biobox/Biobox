import type { APIRoute } from 'astro';
import { putFlash } from '../../admin/flash.ts';
import { submitSave } from '../../admin/saveSubmit.ts';
import { currentSession, hasCsrfField } from '../../server/session.ts';

function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store' },
  });
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const session = currentSession(cookies);
  if (session === null) return seeOther('/admin/login');

  const form = await request.formData().catch(() => null);
  if (form === null || !hasCsrfField(form, session)) {
    return new Response('Bad request', { status: 400 });
  }

  const result = await submitSave(form, session.username, null);

  if (result.kind === 'saved') return seeOther(result.redirect);
  if (result.kind === 'unreadable') return new Response('Bad request', { status: 400 });

  return seeOther(`${result.redirectTo}?resume=${putFlash(result.failure)}`);
};
