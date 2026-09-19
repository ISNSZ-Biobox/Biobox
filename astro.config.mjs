import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

const root = process.cwd();

export default {
  output: 'server',
  adapter: node({ mode: 'standalone' }),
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
