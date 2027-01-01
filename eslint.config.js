import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import vue from 'eslint-plugin-vue';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.tmp/**',
      'playwright-report/**',
      'test-results/**',
      // 其他 agent 的独立 worktree，不属于本工作树源码
      '**/.worktrees/**',
      'qa_reports/**',
      // 外部工具的运行时目录（含 telemetry 脚本），非本项目交付物，未被 git 跟踪
      '.github/**',
      'pnpm-lock.yaml',
    ],
  },

  // 基础规则
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...vue.configs['flat/recommended'],

  // TS 源文件
  {
    files: ['**/*.ts', '**/*.mts'],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },

  // Node 侧脚本与配置：允许 console
  {
    files: [
      'scripts/**/*.ts',
      '**/bench/**/*.ts',
      '**/tsup.config.ts',
      '**/vite.config.ts',
      '**/vitest.config.ts',
      'vitest.shared.ts',
    ],
    rules: { 'no-console': 'off' },
  },

  // e2e mock 服务（Node 运行时脚本）
  {
    files: ['apps/web/e2e/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },

  // Vue 单文件组件
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vue.parser,
      parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.vue'] },
      globals: { ...globals.browser },
    },
    rules: {
      'vue/multi-word-component-names': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },

  // 测试文件
  {
    files: ['**/*.test.ts'],
    rules: { 'no-console': 'off' },
  },

  // Prettier 放最后，关闭与格式冲突的规则
  prettier,
);
