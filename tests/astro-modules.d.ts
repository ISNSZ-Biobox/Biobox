// `.astro` 组件在 vitest 里经 Astro 的 Vite 插件编译后可以直接 import 并渲染，
// 但 tsc 不认识 `.astro` 扩展名，因此在这里给出模块声明，让 tests/ 下的渲染测试能通过 typecheck。
declare module '*.astro' {
  import type { AstroComponentFactory } from 'astro/runtime/server/index.js';

  const component: AstroComponentFactory;
  export default component;
}
