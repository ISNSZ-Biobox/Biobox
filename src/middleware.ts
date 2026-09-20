import type { MiddlewareHandler } from 'astro';
import { redirectLocation } from './server/redirects.ts';

/**
 * F-04：旧路径 301 的请求入口。
 *
 * 每次请求先走这里（早于任何页面读取内容）：第一次请求会读取并校验一次
 * `content/redirects.json`（见 `src/server/redirects.ts` 的缓存与错误策略），
 * 坏配置直接抛错 → 该请求 500 并在服务端日志里带出文件与键，不会被静默忽略。
 *
 * 只对安全方法（GET/HEAD）跳转：详情页是只读的，POST 等写请求不应被 301 到别处。
 * 未命中 redirects 键的路径（含 /admin、/api、静态资源、目标路径本身）原样交给路由。
 */
const REDIRECT_METHODS = new Set(['GET', 'HEAD']);

export const onRequest: MiddlewareHandler = (context, next) => {
  if (REDIRECT_METHODS.has(context.request.method)) {
    const { pathname, search } = context.url;
    const location = redirectLocation(pathname, search);
    if (location !== null) return context.redirect(location, 301);
  }
  return next();
};
