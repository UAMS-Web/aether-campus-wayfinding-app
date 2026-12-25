---
name: javascript-code-quality
description: >-
  The shared code-quality standard for UAMS-Web JavaScript repositories: Prettier for formatting,
  ESLint with the recommended, typescript-eslint, unicorn and compat rules for linting, `tsc --checkJs`
  with `strict` for static analysis over JSDoc types, `eslint --fix` and jscodeshift for automated
  refactoring, and `npm audit`, `publint`, `knip`, `size-limit` and a license check beside them.
  Covers the configuration and CI templates, the `package.json` scripts, the browser floor, raising
  the type strictness one step at a time, and how it differs from the `code-quality` skill. Activate
  when adding or running any of these tools in a JavaScript package, fixing what they report, or
  writing a repository's JavaScript code-quality adoption ticket.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/javascript-code-quality/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): javascript.
-->
# JavaScript code quality

## The standard

Every JavaScript package in UAMS-Web runs the same tools. Each has a template beside this skill and one `package.json` script, so a developer, a hook and CI run the same command.

| Tool | Does | Configuration | Command |
| --- | --- | --- | --- |
| Prettier | Formatting, in check mode in CI | `templates/.prettierrc.json`, `templates/.prettierignore` | `npm run test:format` (`npm run format` writes) |
| ESLint | Linting: `recommended`, `typescript-eslint` type-aware rules over JSDoc-typed files, `unicorn`, `compat` | `templates/eslint.config.js` | `npm run lint` |
| TypeScript (`tsc --checkJs`) | Static analysis, `strict`, no emit | `templates/tsconfig.json` | `npm run types` |
| `eslint --fix`, jscodeshift | Automated refactoring | `templates/eslint.config.js`, `templates/codemod-var-to-const.cjs` | `npm run refactor`, `npm run codemod -- -t codemods/<name>.cjs src` |
| `npm audit` | Known vulnerabilities | `templates/package.json` (`audit` script) | `npm run audit` |
| `publint` | How the package will be read once published | none; the `package.json` fields it reads | `npm run publint` |
| `knip` | Unused files, exports and dependencies | `templates/knip.json` | `npm run unused` |
| `size-limit` | Size budget for a script embedded on pages | the `size-limit` key in `templates/package.json` | `npm run size` |
| `license-checker-rseidelsohn` | No GPL, or anything else outside the allow list, in shipped dependencies | the `licenses` script in `templates/package.json` | `npm run licenses` |
| `engines` and `browserslist` | The Node floor and the browser floor | `templates/package.json` | enforced by `eslint-plugin-compat` in `npm run lint` |

## Adding the tools to a repository

1. Copy the templates to the repository root, `codemod-var-to-const.cjs` to `codemods/var-to-const.cjs`, and `javascript-quality.yml` to `.github/workflows/javascript-quality.yml`. Merge `templates/package.json` into the repository's own `package.json` rather than replacing it: take `engines`, `browserslist`, `scripts`, `size-limit` and `devDependencies`.
2. Fill the `PLACEHOLDER` values, point `size-limit`, `knip.json` and `tsconfig.json` at the repository's real entry and source paths, and set the size budget from a measured build.
3. `npm install`, commit the lock file, and run every script once. Fix or record each finding.

A repository that carries the synced shared files keeps them out of these tools: the templates ignore `.claude/`, `.agents/`, `.cursor/` and the generated instruction files, which are checked at their source.

## Versions and floors

- `typescript` is pinned to `~6.0`: `typescript-eslint` 8.75 supports `typescript` below `6.1.0` (read 2026-12-12). Move both together.
- `engines.node` is `>=22.13`, the floor of `eslint-plugin-unicorn` 80.
- `license-checker-rseidelsohn` is held on `^4.4.2`: 5.0.1 pulls in `@npmcli/arborist`, whose `tar` dependency carried a high-severity advisory on 2026-12-12. Move it when `npm audit` on a scratch install of the newer major reports nothing high.
- `browserslist` is the floor the code promises. `eslint-plugin-compat` reports an API the floor lacks, which it can only do while the floor is written down.

## The audit gate

`npm run audit` runs two checks: the shipped dependencies (`--omit=dev`) fail at `moderate`, and the whole tree, development tools included, fails at `high`. A single `moderate` gate over the whole tree failed on 2026-12-12 on advisories in the license checker's own dependencies, which no published code reaches and which the repository cannot fix. Dependabot proposes the updates.

## Static-analysis strictness

`strict: true` is the floor of a new package. It stands where a PHPStan level does: raise strictness one flag at a time, each in its own commit, fixing what it reports before adding the next:

1. `strict` (the floor).
2. `noImplicitReturns` and `noFallthroughCasesInSwitch`.
3. `noUncheckedIndexedAccess`.
4. `exactOptionalPropertyTypes`.
5. `noPropertyAccessFromIndexSignature` and `noImplicitOverride`.

An existing package that cannot start at `strict` sets `noImplicitAny` and `strictNullChecks` first, records the flags still off on its adoption ticket, and does not add `// @ts-ignore` to get there. Every file that ships is in `include`; types come from JSDoc, so no file has to become TypeScript.

## Automated refactoring

- `npm run refactor` (`eslint --fix`) applies the fixes the lint rules know. Review the diff; a fix can change behavior.
- A jscodeshift codemod covers a change the linter cannot express: keep it in `codemods/`, run it with `--dry --print` first, and commit the result separately from hand edits. `templates/codemod-var-to-const.cjs` is a working starting point. It rewrites a `var` only where the meaning cannot change, and leaves the rest, including a `var` in a loop and a name a function declaration reads. `codemods/` is outside the lint run, because codemod code follows jscodeshift's API, not the style rules.
- There is no counterpart to Rector: nothing applies rule sets that upgrade the code to a language version, and no gating dry run exists. `unicorn`'s fixable rules are the closest to a modernization set.

## Supporting checks left out

- **`osv-scanner`** duplicates `npm audit` plus Dependabot. Revisit it if a dependency source outside the npm registry appears.
- **`are-the-types-wrong`** checks published type files, which a JSDoc package does not ship. Revisit it when a package starts publishing `.d.ts` files.

## CI

`templates/javascript-quality.yml` is one job named `JavaScript quality`, run on pull requests, pushes to `main` and on demand, gated on `RUN_REMOTE_CI` like the other shared workflows. It installs with `npm ci --ignore-scripts` and runs each check in turn, every step even after an earlier failure. A repository whose ruleset requires checks names this job, or an aggregate job that needs it.

## How this differs from `code-quality`, and why

It follows the same structure: one standard table, templates with placeholders, fixed script names, and a CI file copied once that the sync never overwrites. It differs where the ecosystem does:

- One ESLint covers style rules, type-aware rules and compatibility, where PHP needs Rector, PHPStan and Pint.
- Formatting is Prettier and not a lint rule, so no formatting rule runs in ESLint.
- Strictness is compiler flags, not a numbered level.
- The CI job is a template of its own, not a call into `UAMS-Web/uams-ci-workflows`, which has no JavaScript chain.
- Supply-chain and packaging checks (`npm audit`, `publint`, `size-limit`, licenses) are part of the standard, because the package is published and embedded on pages.

## Before a pull request

Run `npm run test:format`, `npm run lint`, `npm run types`, `npm run unused`, and the checks that read what changed (`publint` and `size` after a change to `package.json` or the built files; `audit` and `licenses` after a dependency change).
