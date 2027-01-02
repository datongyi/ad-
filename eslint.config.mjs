import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import security from 'eslint-plugin-security';
import eslintConfigPrettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/out/**',
      '**/build/**',
      '**/release/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/drizzle/**',
      'docs/legacy-v1/**',
      '**/*.d.ts',
      '**/*.d.mts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  security.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'security/detect-object-injection': 'off',
      'no-restricted-properties': [
        'error',
        {
          property: 'innerHTML',
          message: '严禁使用 innerHTML 拼接原始 HTML，防止 XSS 漏洞，请使用 React JSX 渲染。',
        },
        {
          property: 'outerHTML',
          message: '严禁使用 outerHTML 拼接原始 HTML，防止 XSS 漏洞。',
        },
        {
          property: 'insertAdjacentHTML',
          message: '严禁使用 insertAdjacentHTML 注入 HTML 字符串，防止 XSS 漏洞。',
        },
        {
          object: 'document',
          property: 'write',
          message: '严禁使用 document.write。',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
          message: '严禁使用 dangerouslySetInnerHTML，防止临床界面 XSS 注入。',
        },
      ],
    },
  },
  // 第 3 层：shared-types 必须保持纯 TypeScript 契约零外部框架耦合
  {
    files: ['packages/shared-types/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '@ad/*',
            'react',
            'react-*',
            'electron',
            '@nestjs/*',
            'drizzle-orm*',
            'better-sqlite3*',
            'pg',
            'node:*',
          ],
        },
      ],
    },
  },
  // 第 3 层：scale-engine 必须保持端云纯确定性领域引擎，禁止耦合 UI/DB/OS
  {
    files: ['packages/scale-engine/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            'react',
            'react-*',
            'electron',
            '@nestjs/*',
            'drizzle-orm*',
            'better-sqlite3*',
            'pg',
            '@ad/db',
            '@ad/server',
            '@ad/desktop',
          ],
        },
      ],
    },
  },
  // 第 4 层：Drizzle 双库方言严格分离，禁止混用 sqlite-core 与 pg-core
  {
    files: ['packages/db/src/sqlite/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['drizzle-orm/pg-core*', 'pg', '@electric-sql/pglite*'],
        },
      ],
    },
  },
  {
    files: ['packages/db/src/pg/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['drizzle-orm/sqlite-core*', 'better-sqlite3*'],
        },
      ],
    },
  },
  // 第 1 层：Electron 渲染进程严禁直接访问本地库、文件系统或 Node 原生模块
  {
    files: ['apps/desktop/src/renderer/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            'electron',
            'better-sqlite3*',
            'pg',
            '@ad/db',
            '@ad/crypto',
            'node:*',
            'fs',
            'path',
            'child_process',
            'crypto',
          ],
        },
      ],
    },
  },
  // 打包脚本（electron-builder beforeBuild / afterPack CJS 钩子）
  {
    files: ['apps/desktop/resources/scripts/**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        module: 'readonly',
        exports: 'readonly',
        require: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      'security/detect-non-literal-fs-filename': 'off',
    },
  },
  eslintConfigPrettier,
);
