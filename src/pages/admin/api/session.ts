import type { APIRoute } from 'astro';
import { currentSession, jsonUnauthorized } from '../../../server/session.ts';

export const GET: APIRoute = async ({ cookies }) => {
  const session = currentSession(cookies);
  if (session === null) return jsonUnauthorized();

  return new Response(
    JSON.stringify({ ok: true, username: session.username, expiresAt: session.expiresAt }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
};
