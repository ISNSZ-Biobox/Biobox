import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

// F-13：应用层（src/server/session.ts 的 MAX_SAVE_BODY_BYTES）对 login/save 做有界检查；
// 这里把 @astrojs/node 的默认 1GB body 上限收到同值，作为所有路由的进程级兜底。
// 部署侧 Caddy 还应给这些路径设 request_body max_size（>= 该值），三层一致才算完整。
const MAX_BODY_BYTES = 4 * 1024 * 1024;

const root = process.cwd();

export default {
  output: 'server',
  adapter: node({ mode: 'standalone', bodySizeLimit: MAX_BODY_BYTES }),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    server: {
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem}',
          '**/.git/**',
          '**/data/**',
          '**/content/**',
          '**/scripts/**',
          '**/tests/**',
          '**/.codestable/**',
          resolve(root, 'package.json'),
          resolve(root, 'package-lock.json'),
          resolve(root, 'tsconfig.json'),
          resolve(root, 'tsconfig.node.json'),
          resolve(root, 'astro.config.mjs'),
          resolve(root, '.gitignore'),
        ],
      },
    },
  },
  server: { port: 4321, host: '127.0.0.1' },
  site: 'http://localhost:4321',
};
