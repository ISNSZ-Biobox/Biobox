import type { AstroCookies } from 'astro';
import { findSession, type Session } from './auth.ts';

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
  return findSession(dataDir, readToken(cookies));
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

export function hasCsrfField(form: FormData | null): boolean {
  return form !== null && form.get('_csrf') === CSRF_VALUE;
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
