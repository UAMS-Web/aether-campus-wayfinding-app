// ESLint flat configuration for the javascript-documentation skill: JSDoc coverage and tag
// rules for JavaScript that `tsc --checkJs` type-checks through its JSDoc.
//
// Copy to the repository root as `eslint.jsdoc.config.mjs`. Run it on its own:
//
//     npx eslint --config eslint.jsdoc.config.mjs .
//
// or spread it into the repository's main `eslint.config.mjs`:
//
//     import jsdocRules from './eslint.jsdoc.config.mjs'
//     export default [...otherConfigs, ...jsdocRules]
//
// Needs `eslint` 9 or newer and `eslint-plugin-jsdoc` as dev dependencies, on Node 22.13 or
// newer (the plugin's own floor).
import jsdoc from 'eslint-plugin-jsdoc'

// The files this configuration reads; widen it where the repository keeps sources elsewhere.
const files = ['**/*.{js,mjs,cjs}']

export default [
    // Start from the plugin's rules for JSDoc written in the TypeScript type syntax that
    // `tsc --checkJs` reads, reported as errors.
    {
        ...jsdoc.configs['flat/recommended-typescript-flavor-error'],
        files,
    },
    {
        files,
        rules: {
            // Require a block on every exported function, class, class method and constant.
            // `publicOnly` limits the rule to what a module exports, so an unexported helper
            // is left to review. An exported constant (an arrow function's included) is
            // matched on its `export` statement, so `--fix` puts the new block above `export`.
            'jsdoc/require-jsdoc': ['error', {
                publicOnly: true,
                require: {
                    ClassDeclaration: true,
                    ClassExpression: true,
                    FunctionDeclaration: true,
                    FunctionExpression: true,
                    MethodDefinition: true,
                },
                contexts: [
                    'ExportNamedDeclaration:has(> VariableDeclaration)',
                    'ExportDefaultDeclaration > ArrowFunctionExpression',
                ],
                checkConstructors: false,
            }],

            // Every block on a declaration opens with a summary line. A type annotation on a
            // local variable (`/** @type {Map<string, number>} */ const seen = new Map()`) and
            // an inline type cast (`/** @type {Foo} */ (value)`) need none.
            'jsdoc/require-description': ['error', {
                contexts: [
                    'ClassDeclaration',
                    'ClassExpression',
                    'ExportNamedDeclaration:has(> VariableDeclaration)',
                    'FunctionDeclaration',
                    'MethodDefinition',
                    'PropertyDefinition',
                ],
            }],

            // Every `@param` and `@returns` carries a description as well as a type.
            'jsdoc/require-param-description': 'error',
            'jsdoc/require-returns-description': 'error',

            // A `@returns` of `{void}`, `{undefined}` or a promise of either that says nothing is
            // noise: omit the tag, as the PHP skill omits a bare `@return void`.
            'jsdoc/no-restricted-syntax': ['error', {
                contexts: [{
                    comment: 'JsdocBlock:has(JsdocTag[tag=/^returns?$/][rawType=/^\\s*(void|undefined|Promise<\\s*(void|undefined)\\s*>)\\s*$/][description=""])',
                    context: 'any',
                    message: 'Omit a @returns tag for a void result unless it describes a side effect.',
                }],
            }],

            // One space between each part of a tag (`@param {string} name Description.`),
            // never padded into columns, and a wrapped tag description continues two spaces
            // in from the asterisk's following space.
            'jsdoc/check-line-alignment': ['error', 'never', { wrapIndent: '  ' }],

            // No blank line between tags, and one blank line between the description and the
            // first tag.
            'jsdoc/tag-lines': ['error', 'never', { startLines: 1 }],
        },
    },
]
