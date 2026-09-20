import type { APIRoute } from 'astro';
import { putFlash } from '../../admin/flash.ts';
import { submitSave } from '../../admin/saveSubmit.ts';
import {
  MAX_SAVE_BODY_BYTES,
  currentSession,
  hasCsrfField,
  readFormDataWithinLimit,
} from '../../server/session.ts';

function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store' },
  });
}

/**
 * F-20：HTML 表单错误的可操作页面。状态码保持 400（调用方/测试依赖的稳定语义），
 * 但正文是带标题、原因与返回入口的 HTML，而不是裸文本 `Bad request`。
 */
function htmlBadRequest(heading: string, detail: string, backHref: string, backLabel: string): Response {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>${heading} · Biobox</title>
  </head>
  <body style="margin: 2rem auto; max-width: 42rem; padding: 0 1rem; font-family: system-ui, sans-serif; line-height: 1.6;">
    <h1 style="font-size: 1.5rem;">${heading}</h1>
    <p>
      ${detail}
      <a href="${backHref}">${backLabel}</a>.
    </p>
  </body>
</html>
`;

  return new Response(html, {
    status: 400,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const session = currentSession(cookies);
  if (session === null) return seeOther('/admin/login');

  // F-13：与 JSON 保存同一个 body 上限，避免 HTML 表单路径把超大 multipart 整体读进内存。
  const bounded = await readFormDataWithinLimit(request, MAX_SAVE_BODY_BYTES);
  if (!bounded.ok) {
    if (bounded.reason === 'too_large') {
      return new Response('Payload too large', {
        status: 413,
        headers: { 'cache-control': 'no-store' },
      });
    }
    return htmlBadRequest(
      'Form could not be read',
      'The submitted form could not be parsed, so nothing was saved. Return to the new-entry page and submit again',
      '/admin/new',
      'back to new entry',
    );
  }
  const form = bounded.form;

  if (!hasCsrfField(form, session)) {
    return htmlBadRequest(
      'Request rejected',
      'The form was missing a valid session token, so nothing was saved. Sign in again, then retry',
      '/admin/login',
      'go to sign in',
    );
  }

  const result = await submitSave(form, session.username, null);

  if (result.kind === 'saved') return seeOther(result.redirect);
  if (result.kind === 'unreadable') {
    return htmlBadRequest(
      'Form could not be read',
      'The submitted form could not be parsed, so nothing was saved. Return to the new-entry page and submit again',
      '/admin/new',
      'back to new entry',
    );
  }

  return seeOther(`${result.redirectTo}?resume=${putFlash(result.failure)}`);
};
