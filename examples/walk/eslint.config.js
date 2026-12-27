import js from '@eslint/js'
import globals from 'globals'

// Run from the repository root by `npm run lint`, so these paths start there.
export default [
  {ignores: ['.claude/', '.agents/', '.cursor/', 'spike/', '**/node_modules/', 'examples/walk/{www,android,ios}/']},
  js.configs.recommended,
  {files: ['packages/**/*.js', 'examples/walk/src/**/*.js'], languageOptions: {globals: globals.browser}},
  {files: ['examples/linden/**', 'examples/walk/*.js'], languageOptions: {globals: globals.node}},
  // The tests run in Node, and the UI tests and the map tests also use a page's globals.
  {files: ['examples/walk/test/**'], languageOptions: {globals: {...globals.node, ...globals.browser}}}
]
