// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/generated/**',
      '**/next-env.d.ts',
      '**/*.config.{js,mjs,cjs,ts}',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
      // Module boundaries: packages are consumed only through their public entry point,
      // and nothing may import from an app.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@luaflow/*/src', '@luaflow/*/src/*', '@luaflow/*/dist/*'],
              message: 'Import packages through their public entry point.',
            },
            {
              group: ['**/apps/*', '@luaflow/api', '@luaflow/web', '@luaflow/worker'],
              message: 'Packages and apps must not import from apps.',
            },
          ],
        },
      ],
    },
  },
  {
    // Browser dialogs block the page and can't be styled; use useConfirm/useAlert instead.
    files: ['apps/web/**/*.tsx'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'confirm', message: 'Use useConfirm() from components/ui/confirm-dialog.' },
        { name: 'alert', message: 'Use useAlert() from components/ui/confirm-dialog.' },
      ],
      'no-restricted-properties': [
        'error',
        ...['window', 'globalThis'].flatMap((object) => [
          { object, property: 'confirm', message: 'Use useConfirm() instead.' },
          { object, property: 'alert', message: 'Use useAlert() instead.' },
        ]),
      ],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.int.test.ts', '**/*.e2e.test.ts', '**/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  prettier,
);
