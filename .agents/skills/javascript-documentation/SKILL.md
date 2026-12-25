---
name: javascript-documentation
description: >-
  JavaScript documentation discipline for repositories that type their JavaScript with JSDoc and
  check it with `tsc --checkJs`: a JSDoc block on every exported function, class, method and
  constant, with `@param`, `@returns`, `@typedef`, `@property` and `@type` written in the type
  syntax `tsc` reads; single-space tag formatting, no bare `@returns {void}`, and a two-space wrap
  indent; a single-line comment before each logical step in multi-step code; and the rule that
  only the documentation of changed code is revised. Ships an `eslint-plugin-jsdoc` configuration
  template that enforces the tag rules, and the command that runs it. Activate when adding or
  revising JSDoc, inline comments or type annotations in `.js`, `.mjs` or `.cjs` source, when
  adopting or changing the JSDoc lint configuration, or when its lint job fails.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/javascript-documentation/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): javascript.
-->
<!-- cspell:ignore typedef jsdoc HTMLI typdef -->

# JavaScript Documentation (JSDoc, Inline Comments)

This skill covers commenting and documenting JavaScript in a repository that types its code with
JSDoc rather than TypeScript source files: which declarations carry a JSDoc block, how its tags
are written so that `tsc --checkJs` reads the types, the per-action inline comments, the revision
scope rule, and the ESLint configuration that enforces the tag rules.

## How this differs from `php-documentation`

The two skills share the revision scope rule (section 1) and the per-action comment rule
(section 5). They differ where the languages and their tools differ:

| | `php-documentation` | This skill |
| --- | --- | --- |
| Where a type lives | In the signature; PHPDoc adds shapes and descriptions | In the JSDoc: it is the only place a type is written, and `tsc` checks it |
| Tag form | `@param  Type  $name  Text` (two spaces), `@return` | `@param {Type} name Text` (one space), `@returns` |
| A wrapped tag description | A fixed continuation indent per tag (its section 2.4) | Two spaces in from the comment's text column |
| Coverage required of | Every class, member and constant | Every exported declaration; an unexported function still needs its types (section 2) |
| Enforcement | Review | `eslint-plugin-jsdoc` (section 6) for the tags, and `tsc` for the types |
| Logging levels | PSR-3, Laravel's `Log` facade | Not covered: no shared logger is assumed |

The single-space form is not a style preference. In PHPDoc the extra spaces are what separate the
type from the name; in JSDoc the braces do that, and padding the parts into columns is what the
lint rule in section 6 reports.

## 1. When to touch documentation (revision scope)

For each set of code revisions, add or update documentation **only for the code directly
affected by the revisions**. Leave unrelated JSDoc, comments, code and log messages exactly as
they are, even where they could be rephrased.

Revise existing documentation for an affected function or block only when:

1. The documentation is **incorrect** because of the change (fix only the incorrect parts).
2. A line exceeds **80 characters**, counted from the first character after `* ` or `// `.

The lint configuration reports a tag it can check on any line of a file it reads, changed or not.
When it reports a block the change did not touch, fix that block in its own commit, or leave the
file out of the run, rather than rewriting documentation the change has no reason to touch.

## 2. Which declarations carry a JSDoc block

| Declaration | Requirement |
| --- | --- |
| **Exported function** (declaration, expression or arrow) | Summary, then `@param` for each parameter and `@returns` unless the result is `void` (section 3). |
| **Exported class** | Summary saying what the class is for. |
| **Public method of an exported class** | Summary, `@param`, `@returns`. |
| **Private `#method`, class field** | The same by convention: the lint configuration does not require the block, but reports one that has no summary. A field's block carries `@type`. |
| **Exported constant** | Summary describing its meaning, units or allowed values; `@type` where the type is not obvious from the value. |
| **An object shape passed between functions** | A `@typedef` with a `@property` for each key, so the functions can name it. |
| **Unexported function** | Not required by the lint configuration, but its parameters still need `@param` types: under `strict`, `tsc --checkJs` reports an untyped parameter (`TS7006: Parameter 'x' implicitly has an 'any' type`) whether or not the function is exported. |

The lint rule that requires a block covers every ES module export form measured: a named or
default function, class or arrow function, an exported constant, `export { name }` of a local
declaration, and a class's static methods, getters and setters. It does not reach the methods of
an object literal assigned to an exported constant, the methods of an anonymous
`export default class`, or every CommonJS form (`exports.name = ...` was not reported, while
`module.exports.name = function ...` was). Review those by hand. A re-export
(`export { name } from './other.js'`) needs no block here: the declaring module carries it.

A `@type` annotation on a local variable (`/** @type {Map<string, number>} */ const seen = new
Map()`) is a type, not documentation: it needs no summary, and the lint configuration does not
ask for one.

## 3. Tag formatting

| Tag | Form |
| --- | --- |
| `@param` | `@param {Type} name Description.` |
| `@returns` | `@returns {Type} Description.` Never `@return`, which the lint configuration reports. |
| `@type` | `@type {Type}`, on a constant or class field. |
| `@typedef` | `@typedef {object} Name`, followed by one `@property {Type} key Description.` per key. |
| `@throws` | `@throws {ErrorType} When it is thrown.` |

- **One space between each part.** Do not pad names or types into columns.
- **One blank line between the summary and the first tag, and none between tags.**
- **No bare `@returns {void}`.** Omit the tag when a function returns nothing and there is nothing
  to say. Write `@returns {void} <description>` only when the description states a side effect or
  postcondition the reader needs. The same holds for `{undefined}`, `{Promise<void>}` and
  `{Promise<undefined>}`, however the braces are spaced.
- **A wrapped tag description continues two spaces in** from the column where the comment text
  starts, whatever the tag's length:

  ```javascript
  /**
   * Post a size to the parent page.
   *
   * @param {Window} target The window to post to. A frame with no parent posts
   *   nothing, so the call is safe on a page that is not embedded.
   * @returns {boolean} Whether a message was posted.
   */
  ```

- **Refer to other symbols in plain prose** (`resizeFrame()`, the `FrameRegistry` class), not
  with an inline `{@link ...}`. A standalone `@see` tag on its own line is fine.

## 4. Types that `tsc --checkJs` reads

The types inside the braces are TypeScript types, so they are checked, not decorative:

- Use TypeScript syntax: `string[]`, `Record<string, number>`, `'top' | 'bottom'`,
  `{ height: number }`, `Promise<Response>`.
- Name a type from another module with `import('./registry.js').FrameRegistry`, or declare it
  once at the top of the file with `/** @import { FrameRegistry } from './registry.js' */`.
- A type cast is a `@type` block directly before a parenthesized expression:
  `/** @type {Window | null} */ (event.source)`. Without the parentheses it is not a cast: `tsc`
  keeps the expression's own type. A cast needs no summary line.
- A wrong type is reported by `tsc`, not by ESLint. In the scratch package below, changing a
  `@param {FrameSize} size` to `@param {number} size` produced
  `TS2339: Property 'height' does not exist on type 'number'` at the use.

## 5. Per-action inline comments (multi-step logic)

When writing or revising **multi-step logic** (initialization, nested conditionals, loops, event
handlers, a sequence of related statements), put a short **single-line `//` comment immediately
before each logical step**, describing the step that follows. The code should read as a list of
named steps.

1. **One comment per step**, placed before the statement or block it describes.
2. **Imperative, intent-focused wording**: "Read the frame's current height", "Check whether the
   page is embedded", "Send the height to the parent".
3. **Banner comments stay separate.** Keep an existing comment that explains why a region exists,
   and add the per-step comments inside it.
4. **For a condition, comment its intent** ("Check whether the message came from a known
   frame"), not its syntax.
5. **For a loop**, a comment before it states the goal; non-trivial steps inside get their own.
6. **Describe the purpose, not the code** ("Apply the reported height", not "Set
   `frame.style.height`").
7. **A single statement needs no comment.** Use the style once a block has two or more steps.

```javascript
/**
 * Resize a frame to the size its content reported.
 *
 * @param {HTMLIFrameElement} frame The frame to resize.
 * @param {FrameSize} size The size the content reported.
 * @returns {boolean} Whether the frame's height changed.
 */
export function resizeFrame(frame, size) {
    // Read the frame's current height
    const before = frame.style.height

    // Apply the reported height
    frame.style.height = `${size.height}px`

    return before !== frame.style.height
}
```

## 6. The lint configuration

[`templates/eslint.jsdoc.config.mjs`](templates/eslint.jsdoc.config.mjs) is an ESLint flat
configuration built on `eslint-plugin-jsdoc`'s `flat/recommended-typescript-flavor-error` set,
the set for JSDoc written in the type syntax `tsc` reads, with the rules below added.

**Adopt it:**

1. Add the dependencies: `npm install --save-dev eslint eslint-plugin-jsdoc`. The plugin needs
   Node 22.13 or newer.
2. Copy the template to the repository root as `eslint.jsdoc.config.mjs`. Widen its `files` glob
   where sources live outside `.js`, `.mjs` and `.cjs` files.
3. Add a script to `package.json`:

   ```json
   "scripts": {
     "lint:jsdoc": "eslint --config eslint.jsdoc.config.mjs ."
   }
   ```

4. Run it with `npm run lint:jsdoc`. It exits non-zero, naming the file, line and rule, when any
   block breaks a rule.

A repository that already has an `eslint.config.mjs` spreads the template into it instead, and
runs its usual `eslint .`:

```javascript
import jsdocRules from './eslint.jsdoc.config.mjs'

export default [...otherConfigs, ...jsdocRules]
```

**What it reports**, each shown on a planted violation in the scratch package below:

| Planted violation | Rule | Report |
| --- | --- | --- |
| An exported function with no block | `jsdoc/require-jsdoc` | `Missing JSDoc comment` |
| An exported constant with no block | `jsdoc/require-jsdoc` | `Missing JSDoc comment` |
| `@return` instead of `@returns` | `jsdoc/check-tag-names` | `Replace "return" JSDoc tag with "returns"` |
| A misspelled tag (`@typdef`) | `jsdoc/check-tag-names` | `Invalid JSDoc tag name "typdef"` |
| A `@param` name that is not the parameter's | `jsdoc/check-param-names` | `Expected @param names to be "url". Got "href"` |
| A parameter with no `@param` | `jsdoc/require-param` | `Missing JSDoc @param "url" declaration` |
| A block or class field with no summary | `jsdoc/require-description` | `Missing JSDoc block description` |
| A bare `@returns {void}`, `{ void }` or `{Promise<undefined>}` | `jsdoc/no-restricted-syntax` | `Omit a @returns tag for a void result unless it describes a side effect` |
| Tag parts padded into columns | `jsdoc/check-line-alignment` | `Expected JSDoc block lines to not be aligned` |
| A wrapped description not indented two spaces | `jsdoc/check-line-alignment` | `Expected wrap indent` |

`jsdoc/check-line-alignment` reports each padded tag line, but only the first wrong wrap indent
in a block; `--fix` corrects every wrap in the block at once. With `--fix`, `jsdoc/require-jsdoc`
inserts a skeleton block above the declaration (above `export` for an exported constant), holding
an empty summary and an untyped `@param` for each parameter. The summary, type and description
rules then report the skeleton: fill it in rather than committing it.

**What it does not check:** whether a type is right (that is `tsc`'s job, section 4), the
80-character line limit, the per-action comments of section 5, and whether a description says
anything useful. Those stay with review.

**Measured** on macOS (Darwin 25.6.0, Node 22.22.0) in a scratch package with `eslint` 10.17.0,
`eslint-plugin-jsdoc` 63.3.3 and TypeScript 7.0.2 (`tsc --checkJs` with `strict`, `lib` `es2023`
and `dom`): a fully documented module passed both ESLint and `tsc` with exit 0, and each planted
violation in the table above failed ESLint with exit 1 and the report shown. A set of
well-documented forms that must not be reported passed with exit 0: `@import`, `@typedef` with
`@property`, `@callback`, `@template`, `@overload`, a destructured `@param {object} opts` with
`opts.x`, default and rest parameters, a typed local variable, and a `@returns {void}` with a
description. Windows is not yet measured.
