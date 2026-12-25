import js from '@eslint/js';
import compat from 'eslint-plugin-compat';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    {
        ignores: [
            'node_modules/',
            'dist/',
            'coverage/',
            'codemods/',
            '.claude/',
            '.agents/',
            '.cursor/',
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    unicorn.configs.recommended,
    compat.configs['flat/recommended'],
    {
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: { ...globals.browser },
            parserOptions: {
                // PLACEHOLDER: every linted file must be in tsconfig.json, or be listed here.
                projectService: true,
                tsconfigRootDir: import.meta.dirname,
            },
        },
    },
    {
        // Block comments with a leading asterisk are how JSDoc types are written.
        rules: { 'unicorn/no-asterisk-prefix-in-documentation-comments': 'off' },
    },
    {
        // Tooling files run in Node and are outside tsconfig.json, so no type-aware rule runs on them.
        files: ['*.config.js', 'scripts/**', 'tests/**'],
        extends: [tseslint.configs.disableTypeChecked],
        languageOptions: { globals: { ...globals.node } },
        rules: { 'compat/compat': 'off' },
    },
    {
        files: ['**/*.cjs'],
        languageOptions: { sourceType: 'commonjs' },
    },
);
