import { builtinModules } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const MAIN_EXTERNAL_SET = new Set([
  'electron',
  'better-sqlite3-multiple-ciphers',
  'argon2',
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
]);

function isMainExternal(id: string): boolean {
  if (MAIN_EXTERNAL_SET.has(id)) return true;
  return (
    id.startsWith('better-sqlite3-multiple-ciphers/') ||
    id.startsWith('argon2/') ||
    id.startsWith('node:')
  );
}

export default defineConfig({
  main: {
    plugins: [
      {
        name: 'externalize-native-and-electron',
        enforce: 'pre',
        resolveId(source) {
          if (isMainExternal(source)) {
            return { id: source, external: true };
          }
          return null;
        },
      },
    ],
    build: {
      rollupOptions: {
        external: (id) => isMainExternal(id),
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
        },
        output: {
          // 未打包开发态（pnpm dev:desktop / electron out/main/index.js）下补齐 workspace packages/crypto/node_modules 解析路径以加载 argon2
          banner: `(() => { const _fs = require('node:fs'); const _p = require('node:path'); const _devCryptoNm = _p.resolve(__dirname, '../../../../packages/crypto/node_modules'); if (_fs.existsSync(_devCryptoNm) && !module.paths.includes(_devCryptoNm)) { module.paths.push(_devCryptoNm); } })();`,
        },
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        external: ['electron'],
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          patient: resolve(__dirname, 'src/preload/patient.ts'),
        },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
        },
      },
    },
  },
});
