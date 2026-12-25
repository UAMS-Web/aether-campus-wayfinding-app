---
name: javascript-tests
description: >-
  The testing standard for a UAMS-Web JavaScript package, and how to bring one onto it: Vitest
  for unit tests in Node (test/it/expect, test.each datasets, coverage with a stated threshold),
  Playwright for code that needs a real browser (a host page framing a page from another origin,
  postMessage, layout), and Stryker for mutation testing, with how to read a surviving mutant and
  when to annotate one with its reason instead of killing it. Ships copyable Vitest, Playwright
  and Stryker configurations, example tests and the package.json scripts. Activate when adding
  or writing tests in a JavaScript repository, adding a test harness to one that has none,
  deciding which suite a new test belongs in, pinning the behavior of untested JavaScript before
  changing it, reading or recording a Stryker survivor, or asking why a JavaScript test passes
  when it should not. For PHP use the tests and pest-testing skills instead.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/javascript-tests/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): javascript.
-->
<!-- cspell:ignore isinstance -->

# JavaScript tests

## The standard

Every UAMS-Web JavaScript package has tests, held to the same bar as the PHP repositories: behavior pinned before it changes, every killable mutant dead, and every survivor that remains explained on the line it survives on. Three suites carry it:

| Suite | Tool | Runs in | What it is for |
| --- | --- | --- | --- |
| Unit | Vitest | Node, no DOM | Logic: parsing, validation, arithmetic, state. Fast, runs anywhere. |
| Browser | Playwright | Real Chromium | What needs a page: frames, `postMessage` across origins, layout, events a person causes. |
| Mutation | Stryker | The unit suite | Whether the unit suite would notice the code changing. |

**Keep the browser layer thin.** Logic goes in modules the unit suite can import; the code that touches `window`, a frame or the layout calls them and does little else. The unit suite then covers the logic, Stryker measures it, and the browser suite covers the wiring. A package whose logic lives in its browser glue can only be tested slowly and cannot be mutation-tested at all, because Stryker runs the unit suite.

The versions this skill was written and run against, all from the npm registry on 2026-12-12, on macOS (Darwin 25.6.0) under Node 22.22.0: `vitest` and `@vitest/coverage-v8` 5.1.2, `@playwright/test` 1.66.0 with Chrome Headless Shell 160.0.8195.19, `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` 10.1.1. Windows is not yet measured. Re-read the registry before quoting a version, and re-run the templates when a major moves.

### How this differs from the PHP skills

- `tests` is the PHP standard: which PHP and which Pest, the WordPress unit and integration layers, the floor lint job, full-coverage tickets. Its principles carry over (pin before changing, prove each pin bites, mutation is the bar); its tooling does not.
- `pest-testing` is Pest syntax and the `--mutate` plugin's annotation mechanics. Stryker's annotation works differently (see [Recording a survivor](#recording-a-survivor)); do not carry Pest's placement rules over.
- `host-app-tests` runs a PHP package's tests inside the booted application that hosts it, because they cannot run anywhere else. For a script that runs on someone else's page, the browser suite plays that part: it builds the host page itself, serves it from one origin and the framed page from another, and checks the result in a real browser. No host checkout or worktree is involved.

These skills are delivered to PHP repositories, so a repository that has only this skill does not carry them.

## Adopting the harness

The templates are in [`templates/`](templates/). Files that a whole-tree linter or test runner would otherwise pick up ship as `*.dist`; copy each and drop the suffix.

1. Copy `vitest.config.js.dist`, `playwright.config.js.dist` and `stryker.config.mjs.dist` to the repository root, and `tests/browser/serve.mjs.dist` to `tests/browser/serve.mjs`.
2. Merge [`package-scripts.json`](templates/package-scripts.json) into `package.json`: its `scripts` and its `devDependencies`. The versions are exact, so every machine runs the same tools; Dependabot or the update ticket moves them.
3. `npm install`, then `npx playwright install chromium`. Playwright downloads its browser to a per-user cache (`~/Library/Caches/ms-playwright` on macOS), not into `node_modules`, so a fresh machine or CI job needs this step even when `node_modules` is restored.
4. Add the outputs to `.gitignore`: `coverage/`, `reports/`, `test-results/`, `playwright-report/`, `.stryker-tmp/`.
5. Replace the example tests and fixtures (`tests/unit/example.test.js.dist`, `tests/browser/example.spec.js.dist`, `tests/browser/fixtures/*.html.dist`) with the package's own. The examples test a `heightFor()` function in `src/height.js` and an `attach()` function in `src/host.js`, which size a frame to the height its page reports. They show the shapes; the names are not a convention.
6. List the browser-only modules in both `vitest.config.js` (coverage `exclude`) and `stryker.config.mjs` (a `!` entry in `mutate`), each with the browser spec that covers it. The two lists stay the same.
7. Run all three and read each result (below) before calling the harness done.

| Script | Runs | Passes when |
| --- | --- | --- |
| `npm test` | the unit suite | every test passes, and at least one test file was found |
| `npm run test:coverage` | the unit suite with coverage | as above, and every threshold is met |
| `npm run test:browser` | the browser suite | every spec passes; `test.only` left in a file fails the run (`forbidOnly`) |
| `npm run mutate` | Stryker over the unit suite | the mutation score is at least `thresholds.break` (100) |

## Which suite a new test belongs in

- **The unit suite**, when the behavior can be observed by calling a function and reading what it returns or throws. This is the default.
- **The browser suite**, when the behavior only exists in a page: a message crossing a frame boundary, an origin check, a size the layout computes, an event a person causes. Assert what a person would see (the rendered height, the visible text), not an internal variable.
- **Both**, when browser glue calls unit-tested logic: the unit suite covers the logic's cases, and one or two browser specs prove the wiring. Do not repeat the whole case table in the browser.

A unit test does not reach for a fake DOM (`jsdom`, `happy-dom`) to test browser behavior. A fake DOM has no layout and no real origins, which is usually the behavior in question, so a test there passes for reasons the browser does not share. Use one only for DOM manipulation that has no layout or origin in it, and say so in the test file.

## Writing a unit test

```js
import { describe, expect, test } from 'vitest'

import { heightFor } from '../../src/height.js'

describe('heightFor', () => {
    test.each([
        { height: 300, expected: 300 },
        { height: 10_000, expected: 5_000 },
    ])('returns $expected for a reported height of $height', ({ height, expected }) => {
        expect(heightFor({ type: 'resize', height }, { max: 5_000 })).toBe(expected)
    })
})
```

- `test` and `it` are the same function; pick one per repository. `describe` groups by the unit under test.
- **Datasets are `test.each` rows.** A boundary that is not tested is then a row a reader can see is missing. Name the case with `$field` (object rows) or `%s` (array rows) so a failure says which row.
- **Await every asynchronous expectation** (`await expect(promise).resolves...`). Vitest 5 fails a `.resolves` or `.rejects` left without `await` on its own; a hand-rolled promise check is not covered by that.
- The template sets `expect.requireAssertions`, so a test that makes no assertion fails (`expected any number of assertion, but got none`) instead of passing. Measured: the same test passes under Vitest 5.1.2's defaults.

### Coverage

The template's thresholds are 100 for lines, branches, functions and statements, over `src/` less the browser-only list. A repository that lowers one writes the reason and the ticket that raises it again on the line. Coverage says a line ran, not that a test would notice it changing, so meeting the threshold is necessary and never the bar: the mutation run is.

## The browser suite

The Playwright template starts two copies of `tests/browser/serve.mjs`, a dependency-free static server, on ports 4173 and 4174. The host page loads from one and frames a page from the other, so `postMessage`, `event.origin` and cross-origin frame access behave as they do on a real site. **A browser test whose host and framed pages share an origin cannot see an origin bug.**

- **Assert on what renders**: `await expect(locator).toHaveCSS('height', '600px')`, `toHaveText`, `toBeVisible`. Playwright's `expect` on a locator retries until it holds or times out, so it waits for the page without a sleep.
- **Pin each check with a spec that fails without it.** The example host accepts a message only when both its origin and its sender (`event.source`, the framed window) match. One spec frames a page from an origin the host was not told to trust, and another posts a message from the host page itself, which has a trusted origin but is not the frame; deleting either check fails one of them.
- **A negative assertion needs the event to have happened first.** "The height did not change" holds immediately, before any message has arrived, so on its own it can pass whatever the code does. The example host page counts every message it receives (`window.seen`), and the negative spec waits for that count with `expect.poll` before asserting. On the measuring machine the frame's message arrived before the assertion even without the wait, because `page.goto` waits for the frame's load event; the wait is there so the result does not depend on that timing.
- **Never commit `test.only`**: the template's `forbidOnly` fails the run on one.
- Each spec runs in a fresh browser context, so storage and listeners do not leak between tests.

## Mutation testing

Stryker changes the source one small edit at a time (a condition forced `true` or `false`, an operator flipped, a string emptied) and runs the unit suite against each. **A surviving mutant is a false-green test**: the code changed and nothing failed. **The criterion is no unexplained survivors, never a score for its own sake**: a run is done when every survivor has been killed, deleted or annotated as below, and a score of 100 reached by any other route (a narrowed `mutate`, a blanket annotation) does not meet it. This is the bar the [`adversarial-review`](../rule-adversarial-review/SKILL.md) rule's mutation step holds a change to.

**Read the run, not only the exit code.** Stryker prints a table (`killed`, `survived`, `no cov`, `timeout`, `errors`) and every survivor as a diff with its file, line and column:

```
[Survived] ConditionalExpression
src/height.js:9:29
-       if (message === null || typeof message !== 'object') return null
+       if (message === null || false) return null
```

The template also writes `reports/mutation/mutation.json`, with every mutant's status; read it when the counts matter (below). A `mutate` pattern that matches no file is not a silent pass with this configuration: measured, Stryker warns `did not result in any files`, instruments 0 mutants, and exits 1 with `No tests were executed`. Read the `Instrumented N source file(s) with M mutant(s)` line all the same: it is the run's own statement of what it measured.

### Every survivor ends killed, deleted or annotated

1. **A coverage gap: kill it.** Add the input that tells the mutant apart. The survivor above is one: without the `typeof` check, `heightFor(undefined)` throws instead of returning `null`, and no test passed `undefined`. One `test.each` row kills it.
2. **Dead code: delete it.** A value that is computed and never read, a branch no input reaches.
3. **An equivalent mutant: annotate it with its reason.** No input can tell it apart, and the code stays for a reason the tests cannot see.

There is no fourth disposition: a survivor is never simply left. When an equivalent mutant guards nothing at all, remove the redundant code instead of annotating it.

### Recording a survivor

The annotation is a comment on the line above, naming the mutator and giving the reason after a colon:

```js
// Number.isFinite below already rejects a non-number, so no input tells this line's `false`
// mutant apart; the check stays because it narrows `height` to a number for tsc.
// Stryker disable next-line ConditionalExpression: equivalent, Number.isFinite rejects every non-number; kept to narrow the type
if (typeof height !== 'number') return null
if (!Number.isFinite(height) || height < 0) return null
```

- **The reason travels with the mutant.** Stryker records the text after the colon as the mutant's `statusReason` in the JSON report, with status `Ignored`. Measured with `@stryker-mutator/core` 10.1.1.
- **Always name the mutator.** `// Stryker disable next-line all` silences every mutator on the line, which is the same blanket suppression Pest's bare marker is.
- **The annotation silences every mutant of that mutator on the line, killable or not.** Measured: the annotation above ignored two `ConditionalExpression` mutants, the surviving `false` and the `true` that the tests killed before it was annotated. So put the equivalent expression on a line of its own, as above, where the original read `if (typeof height !== 'number' || !Number.isFinite(height) || height < 0)` and an annotation would have hidden the killable mutants of the other two conditions as well.
- **Count what the annotation removed.** In `reports/mutation/mutation.json`, the `Ignored` mutants for the file are the annotation's whole effect; each should be one you judged. An `Ignored` count that grows when an annotation is added, by more than the survivors it was written for, has hidden a mutant nobody judged.
- **Ignored mutants are left out of the score.** The run above reports 100 with 23 killed and 2 ignored. A score is therefore only as honest as its annotations, and a pull request that adds one says so.
- **`// Stryker disable` without `next-line`** turns a mutator off until a matching `// Stryker restore`. Do not use it for a single survivor: it reaches every line below it, including ones written later.
- **Not substitutes:** `mutator.excludedMutations` (a mutator off across the repository) and a file left out of `mutate` (beyond the browser-only list). Neither carries a reason at the line a reader is looking at.

## Pinning current behavior before a change

Before changing JavaScript that has no tests, pin what it does now, whether or not that is right, so the change shows up as a difference:

1. Find the observable behavior the change could affect: return values, thrown errors, messages sent, what renders.
2. **Take the expected values from the code, not from intent.** For large output, an empty `toMatchInlineSnapshot()` is filled in with the current value by the first local run (measured: a plain `vitest run` reported `Snapshots 1 written`); review what it wrote and commit it. `vitest -u` overwrites a snapshot that no longer matches, so it is never the way to make a red pin green.
3. **Prove each pin bites**: break the code by hand, see the test fail, restore it. `npm run mutate` does this systematically for the unit suite.
4. Name a pin for the behavior it observes. When the current behavior is believed wrong, say so and link the issue: `test('currently accepts a negative height (#123)', ...)`.
5. Commit the pins first, green against the unchanged code, then the change, so its diff shows every expectation it alters.

## A test that cannot fail

Each of these passes whatever the code does. Look for them in review:

- **No assertion.** The template's `requireAssertions` fails it; without that setting it passes.
- **An asynchronous assertion nothing awaits.** Vitest 5 catches `.resolves` and `.rejects`. A `.then(() => expect(...))` that is not returned or awaited is caught only when its promise settles while the run is still going (measured: the test reads passed and the run exits 1 on the unhandled error); one that settles later, in a test with any other assertion, is lost and the run exits 0.
- **A negative browser assertion made before the event**, covered above.
- **A browser test with one origin**, where the origin check under test is never exercised.
- **Asserting the mock you just configured.** A test that stubs a function to return `5` and asserts `5` tests the stub.
- **A snapshot regenerated with `-u` without reading the diff.** The snapshot then records whatever the code does now.
- **A covered line no assertion depends on.** Coverage reports it; only a surviving mutant shows it.

Two quick checks for a test you just wrote: break the line it is about and watch it fail, and run `npm run mutate` on the file.

## Out of scope here

- Linting, formatting and type checking (ESLint, Prettier, `tsc --checkJs`) belong to the [`javascript-code-quality`](../javascript-code-quality/SKILL.md) skill.
- Which repositories receive this skill is the `javascript` sync profile's decision, recorded in `shared/manifest.json` of `UAMS-Web/uams-claude-skills`.
