---
name: javascript-security-audit
description: >-
  Run a multi-agent security audit of a JavaScript repository's first-party code: browser
  scripts, Node build and release scripts, `package.json` and its lockfile, and the GitHub
  Actions workflows that build and publish the package. Fans out one finder agent per domain
  (cross-window messaging with `postMessage`, DOM injection and XSS, Content Security Policy
  compatibility, prototype pollution and unsafe parsing of message data, secrets, supply chain,
  and Actions workflows), adversarially verifies every candidate against who controls the input
  (another origin's window, a link someone was sent, the page that embeds the script, the
  maintainer), then writes a severity-ranked report. After you review it, it files each approved
  finding: an exploitable, unfixed vulnerability in a public repository as a draft repository
  security advisory, and anything else as a GitHub issue. Activate when the user asks to audit a
  JavaScript package or browser script for security, review `postMessage` handling or origin
  checks, check a script against a strict Content Security Policy, scan for XSS, prototype
  pollution or committed secrets in JavaScript, invokes `/javascript-security-audit`, reviews a
  JavaScript diff for security, or needs the security lens of an adversarial review in a
  JavaScript repository. The PHP counterpart is the `security-audit` skill.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/javascript-security-audit/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): javascript.
-->
<!-- cspell:ignore AGPL AIza AKIA deepmerge devtool formaction ghsa lodash npmignore npmrc onerror onmessage pnpm postinstall preinstall writeln -->

# JavaScript security audit (multi-agent, report-first)

A security audit for a repository whose code is JavaScript. It runs a bundled multi-agent
**workflow** that finds, adversarially verifies and triages, hands you a report to review, and
only then files findings. The verification step is the point: a browser script is full of
`addEventListener('message', …)` calls and `innerHTML` writes, and most of them are safe once you
know who can send the message or write the value. Every candidate is checked against that before
it reaches you.

## How it differs from `security-audit`

The `security-audit` skill audits PHP repositories, and this skill keeps its shape: the same
find, verify and triage phases, the same two verification lenses, the same report and the same
filing routes. What changes is the threat model and the domains.

| | `security-audit` (PHP) | `javascript-security-audit` |
| --- | --- | --- |
| Who the attacker is | an anonymous HTTP client, then an authenticated editor, then an administrator | another origin's window (a frame, an opener, a page that frames this one), then whoever writes a link someone opens, then the page author who embeds the script, then the maintainer |
| Where input enters | the request: query, body, headers, uploads | `MessageEvent.data`, `location`, `document.referrer`, `window.name`, `data-*` attributes, storage, network responses |
| Domains it adds | | `postMessage` origin and source checks, CSP compatibility, prototype pollution, npm supply chain, publish workflows |
| Domains it drops | | server-only classes: SQL injection, SSRF, XXE, path traversal, deserialization, access control |
| Escaping layer | Blade, Antlers or `esc_*()` | none by default: the DOM APIs either parse HTML or they do not |

The two skills go to different repositories (`security-audit` to the `php` profile, this one to
`javascript`), so a repository with both kinds of code takes both profiles and runs each.

## Trust model

Decide who controls each input before you rate a finding.

- **Another origin's window: highest concern.** Any page can frame a page that allows it, be
  framed by it, or open it, and then send it messages. A `message` listener that does not check
  `event.origin` accepts data from all of them. This attacker needs no account and no click
  beyond visiting a page.
- **Whoever writes a link: high.** `location.search`, `location.hash`, `document.referrer` and
  `window.name` are chosen by whoever built the URL or the page that navigated here.
- **The page author who embeds the script: low, by design.** `data-*` attributes, constructor
  options and the host page's own markup are configuration from the site that chose to load the
  script. A value from there reaching `innerHTML` is the author's choice, not an attack, unless
  the author's page copies visitor input into it.
- **The maintainer and CI: trusted, but audit the boundary.** Build scripts, the lockfile and the
  workflows run with the repository's tokens. The finding there is a path by which someone
  outside that circle gets into them: a pull request title in a shell, a dependency's install
  script, a publish token in a job that runs pull-request code.

A value read back from storage, or from an endpoint on the script's own origin, is only as
trusted as whoever first wrote the data, not the code that stored or served it: a hash saved to
`localStorage`, or a visitor's comment returned by the same origin, is still attacker input.

A hardening or hygiene finding needs no attacker-controlled input: a Content Security Policy
incompatibility, a committed secret, a supply-chain gap, or a workflow's permissions, action pin or
missing provenance. For these the domain's definition is the test.

## Domains

Each domain lists the patterns its finder searches for, the fixture pair under
[`fixtures/`](fixtures/) that shows one case it must report and one it must not, and the question
the verifier asks. A hit on a pattern is a place to look, not a finding: the safe fixtures match
most of the same patterns.

### `post-message`: cross-window messaging (CWE-346, CWE-345)

Search for:

- `addEventListener('message'` and `addEventListener("message"`, `onmessage =`, and
  `new MessageChannel(` / `BroadcastChannel(` receivers.
- `postMessage(` with `'*'` or `"*"` as the target origin.
- `event.origin`, `e.origin`, `.origin ===`, `.origin !==`, `.startsWith(`, `.includes(` and
  `.indexOf(` near an origin, and `event.source`.

A `MessagePort` message has an empty `event.origin`, and a `BroadcastChannel` carries only
same-origin messages. For a port, check the handshake that transferred it, which is where
`event.origin` and `event.source` can be compared.

What a finding is:

- A receiver that acts on `event.data` without comparing `event.origin` to the origin it was
  given, with `===` against an exact string or an allowlist of exact strings. A substring or
  prefix test (`origin.includes('example.org')`, `origin.endsWith('example.org')`) admits
  `example.org.attacker.test` and `attacker-example.org`, and is the finding too.
- A receiver that does not compare `event.source` to the window it expects (the frame's
  `contentWindow`, `window.parent`), where two frames from one origin must not be confused.
- A sender that posts a token, a session value, user data or anything else sensitive with `'*'`
  as the target origin: a frame that has navigated elsewhere receives it.
- What the receiver does with the data decides severity: setting a height is low, navigating to a
  URL from the message (`location.href = data.url`, which accepts `javascript:`) or writing it
  into the DOM is high.

Fixtures: [`planted.js`](fixtures/post-message/planted.js) (no origin check, a navigation from
the message, a token sent to `'*'`), [`safe.js`](fixtures/post-message/safe.js) (exact origin and
source checks, a number validated, a named target origin).

### `dom-injection`: DOM injection and XSS (CWE-79, CWE-94, CWE-95)

Search for:

- HTML sinks: `.innerHTML =`, `.outerHTML =`, `.insertAdjacentHTML(`, `document.write(`,
  `document.writeln(`, `createContextualFragment(`, `DOMParser` output adopted into the page,
  jQuery `.html(`, `.append(` and `$(` given a string that holds markup, Alpine `x-html`, Vue
  `v-html`, React `dangerouslySetInnerHTML`.
- Code sinks: `eval(`, `new Function(`, `setTimeout(` and `setInterval(` with a string argument,
  `import(` of a computed specifier.
- URL sinks: `script.src =`, `iframe.src =`, `a.href =`, `location =`, `location.href =`,
  `location.assign(`, `location.replace(`, `window.open(`, `form.action =`, and any
  `setAttribute('src' | 'href' | 'action' | 'formaction', …)`.
- Sources: `location.search`, `location.hash`, `URLSearchParams`, `document.referrer`,
  `window.name`, `event.data`, `localStorage` and `sessionStorage`, `fetch(` responses.

What a finding is: a source from the trust model's first two tiers reaching a sink without being
written as text (`textContent`, `createTextNode`, `setAttribute` on a non-URL attribute) or
validated for its context. A URL is validated by parsing it with `new URL()` and checking the
protocol against an allowlist (`https:`, and `http:` only where that is intended); a string check
for `javascript:` misses `JaVaScRiPt:` and leading whitespace. A sanitizer (DOMPurify) is a
protection only when it runs on the exact value that reaches the sink, after any later string
concatenation.

Fixtures: [`planted.js`](fixtures/dom-injection/planted.js) (a query parameter into
`innerHTML`, a script URL from the hash, `new Function` over a `data-*` value),
[`safe.js`](fixtures/dom-injection/safe.js) (`textContent`, a parsed and allowlisted URL, a lookup
table of functions). The `new Function` case in the planted file reads a `data-*` attribute, the
page author's tier: the verifier confirms it as a CSP and code-execution finding whose severity
depends on whether any page copies visitor input into that attribute.

### `csp`: Content Security Policy compatibility (a hardening finding; CWE-95 where a string is evaluated)

The script must run under a strict policy: `script-src` with no `'unsafe-inline'` and no
`'unsafe-eval'`, and `style-src` with no `'unsafe-inline'`. A script that needs either forces
every page that embeds it to weaken its policy, which removes the defense that would have
contained an XSS elsewhere on that page.

Search for:

- `eval(`, `new Function(`, string arguments to `setTimeout(` and `setInterval(`, and
  `import(` of a `data:` or `blob:` URL.
- Inline script: a `<script>` element given `.textContent`, `.text` or `.innerHTML`, and markup
  strings containing `<script`.
- Inline handlers: `setAttribute('on…', …)` and markup strings containing ` on…=`.
- Inline styles: `setAttribute('style', …)`, a created `<style>` element given text, and markup
  strings containing ` style=` or `<style`. Writing
  `el.style.height` or calling `el.style.setProperty(` is allowed by a strict policy and is not
  this finding.
- Build output: a bundler setting that emits `eval` (a development `devtool` such as `eval` or
  `eval-source-map` in a production config) or writes a runtime chunk inline.

What a finding is: any of these in code that ships to a browser. Rate it a hardening finding
(medium at most) unless it is also a `dom-injection` finding, which keeps its own severity.

Fixtures: [`planted.js`](fixtures/csp/planted.js) (a string timer, an inline script element, an
inline style attribute, an inline handler), [`safe.js`](fixtures/csp/safe.js) (function
references, a style property, `addEventListener`).

### `prototype-pollution`: prototype pollution and unsafe parsing of message data (CWE-1321, CWE-20)

Search for:

- Recursive merge, extend, `set(obj, path, value)` and `assign` helpers written in the
  repository, and calls to library equivalents (`lodash.merge`, `lodash.set`, `deepmerge`,
  `$.extend(true, …)`) on parsed input.
- Bracket writes with a key from input: `obj[key] =` where `key` comes from `event.data`, a
  query string, a `JSON.parse` result or a split string.
- `JSON.parse(` on `event.data`, a query parameter, storage or a response, and whether it sits in
  a `try` and whether the result's shape is checked before use.
- `for (const key in …)` over parsed input without an own-property check.

What a finding is: input that can carry `__proto__`, `constructor` or `prototype` as a key
reaching a write on an ordinary object, which then changes every object in the page (a polluted
`isAdmin`, `href` or `innerHTML` default turns into whatever gadget the page has). The protections
are skipping those three keys at every depth, copying only an allowlist of named keys, or storing
into a `Map`. Two checks look like protections and are not on their own: an `Object.create(null)`
target covers only the top level of a nested write, and `Object.hasOwn` on the parsed input passes
`__proto__`, which `JSON.parse` creates as an own property. A `JSON.parse` with no `try`
around it on attacker data is a lower finding of its own: a malformed message throws inside the
listener and can stop a script that handles every message in one place.

Fixtures: [`planted.js`](fixtures/prototype-pollution/planted.js) (a recursive merge of a parsed
message, a two-level write whose keys come from the message),
[`safe.js`](fixtures/prototype-pollution/safe.js) (`try` around the parse, a shape check, an
allowlist copied into a prototype-free object).

### `secrets`: committed secrets (CWE-798, CWE-540)

Search for:

- String literals assigned to names containing `key`, `token`, `secret`, `password`, `auth` or
  `credential`, in source, tests, scripts, `.npmrc`, `.env*` files other than `.env.example`, and
  workflow files.
- Provider token shapes: `ghp_`, `github_pat_`, `npm_`, `sk_live_`, `AKIA`, `AIza`, `xox`,
  `-----BEGIN` private keys.
- A real value as a fallback: `process.env.X || '…'`, `process.env.X ?? '…'`, and the same with
  `import.meta.env`.
- Values a bundler substitutes into browser code: `define` entries and `VITE_`, `NEXT_PUBLIC_` or
  `PUBLIC_` variables, which ship to every visitor.
- Source maps published with the package that embed the original source of a file holding one.

What a finding is: a value that authenticates somewhere. Check before rating it: a placeholder,
or a fixture that authenticates nowhere, is informational at most. A key meant to be public (a
maps key restricted to a referrer) is not a secret, but say what restricts it.

Fixtures: [`planted.js`](fixtures/secrets/planted.js) (a literal bearer secret, a literal
fallback for an environment variable; both are fake), [`safe.js`](fixtures/secrets/safe.js) (the
environment with no fallback, and a clear error when it is missing).

### `supply-chain`: dependencies, install scripts and license (CWE-1357, CWE-829)

Search `package.json`, the lockfile, `.npmrc` and the files the package publishes for:

- No committed lockfile (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`), or a CI job that
  runs `npm install` instead of `npm ci`, so the tree that runs is not the tree that was reviewed.
- Ranges that accept anything: `*`, `latest`, `x`, an empty string, and `>=` with no upper bound.
- Dependencies from outside the registry: `github:`, `git+`, `http:` and `https:` tarball URLs,
  and `file:` paths outside the repository.
- Lifecycle scripts in the package's own `package.json` (`preinstall`, `install`, `postinstall`,
  `prepare`) that fetch and run code (`curl … | sh`, `node -e` over a download), and new
  dependencies whose own install scripts run on every `npm ci`.
- A lockfile entry whose `resolved` URL points at a host other than the configured registry.
- The package's published contents: no `files` allowlist (or `.npmignore`) so tests, fixtures,
  `.env` files or source maps ship to npm.
- Licenses: a runtime dependency under GPL, AGPL or another license the organization does not
  ship, and a missing `license` field on the package itself.

What a finding is: a way for code nobody reviewed to run on a developer machine, in CI or in the
published package. `npm audit` covers known CVEs in the tree; this domain covers the paths that
let a future bad version in, so run both and say which reported what.

Fixtures: [`planted.package.json`](fixtures/supply-chain/planted.package.json) (an `install`
script that pipes a download to a shell, `*` and `latest` ranges, a GitHub dependency, no lockfile
beside it), [`safe.package.json`](fixtures/supply-chain/safe.package.json) with
[`safe.package-lock.json`](fixtures/supply-chain/safe.package-lock.json) (no lifecycle
script, no dependency from outside the registry, a `files` allowlist, a lockfile that matches the
manifest). The fixture names keep dependency scanners from reading
them as real manifests.

### `actions`: the workflows that build and publish (CWE-78, CWE-829, CWE-250)

Search `.github/workflows/` and any composite actions in the repository for:

- `${{ github.event.* }}`, `${{ github.head_ref }}` and step outputs built from them inside a
  `run:` script. Pass the value through `env:` and quote the shell variable instead.
- `pull_request_target`, `workflow_run` or `issue_comment` together with a checkout of the pull
  request's head, followed by any step that runs its code (`npm install`, `npm ci`, a build, a
  test). The ref is `github.event.pull_request.head.sha` or `head.ref` under
  `pull_request_target`, `github.event.workflow_run.head_sha` or `head_branch` under
  `workflow_run`, and `refs/pull/<number>/head` under `issue_comment`.
- `permissions: write-all`, no `permissions` block (the token then gets the repository default),
  and write scopes on a job that does not need them.
- Third-party actions pinned to a branch (`@main`, `@master`) instead of a tag or a commit.
- Publish steps: `NPM_TOKEN` or `NODE_AUTH_TOKEN` in a job that a pull request can trigger, or in
  a job that runs before the code is checked, and `npm publish` without `--provenance` where the
  package is public.
- `actions/cache` keys a pull request can write and a release job then restores.

What a finding is: a path by which someone who can open a pull request or an issue runs code with
the repository's token or secrets; or, as a hardening finding, more reach than a job needs (the
permissions, pinning and provenance patterns above). An expression whose value the repository's own settings fix,
such as `github.event_name` or `github.ref` on a push, is not attacker-chosen.

Fixtures: [`planted.yml`](fixtures/actions/planted.yml) (a `pull_request_target` checkout of the
head that then installs and publishes, a title in a shell, `write-all`, an action on `@main`),
[`safe.yml`](fixtures/actions/safe.yml) (a read-only token for pull requests, the title through
`env:`, publishing only on a tag push, with provenance). Both sit outside `.github/workflows/` and
never run.

## Invocation

| Command | Scope |
| --- | --- |
| `/javascript-security-audit` | Full first-party sweep (default). |
| `/javascript-security-audit <path> [<path> …]` | Restrict to the given paths and the code they call into, such as `src/child.js`. |
| `/javascript-security-audit --since main` | Audit only what changed against a ref. |
| `/javascript-security-audit --quick` | Skip the workflow and do a single-agent pass (cheaper, shallower). |

## Procedure

### 1. Resolve scope and build the workflow's `args`

First decide what counts as first-party: the directories holding the repository's own source,
scripts and tests, `package.json` and its lockfile, and `.github/workflows/`. Never `node_modules/`
or build output (`dist/`, `build/`, `coverage/`), unless the build output is committed and
published, in which case the published file is in scope because it is what visitors run. Pass the
list as `firstParty` whenever it differs from the workflow's default (`src/`, `scripts/`,
`package.json`, the npm, pnpm and Yarn lockfiles, `.npmrc`, `.github/workflows/`,
`.github/actions/`). Add each committed `.env*` file (`git ls-files '.env*'`); leave a local,
untracked one out, so its values are never read into an agent's transcript.

- **Default, no arguments**: `{ mode: 'full', firstParty: [<first-party paths>] }`.
- **Path arguments**: `{ mode: 'paths', files: [<those paths>] }`.
- **`--since <ref>`**: run `git diff --name-only <ref>...HEAD`, keep only first-party paths, and
  pass `{ mode: 'diff', files: [<changed first-party files>], baseRef: '<ref>' }`. If the diff is
  empty, say so and stop. `git` prints forward-slash paths on Windows and macOS; pass them
  through unchanged.

### 2. Run the workflow

Invoke the bundled script. This skill's instruction to call `Workflow` is the opt-in; you do
**not** need to ask the user again:

```
Workflow({ scriptPath: ".claude/skills/javascript-security-audit/javascript-security-audit.workflow.js", args: <from step 1> })
```

It fans out one finder per domain above, each told to read this file's section for its domain
before it searches. Every candidate then goes to two adversarial verifiers, a sink lens (does the
value reach the sink un-neutralized?) and a reach lens (who can actually send or write it?). A
confident refutation from either drops the candidate; a confirmation keeps it; a candidate
neither can settle is kept as `uncertain`. A triage pass then deduplicates, re-ranks and lists
coverage gaps, and the script returns `{ summary, findings[], gaps[], counts }`. Watch progress
with `/workflows`.

> `--quick` mode: skip the Workflow call. Read the trust model and the domains above, do one
> read-only pass yourself, refute each candidate against the trust model before keeping it, and
> produce the same report shape. Use only when the user explicitly wants it cheap.

### 3. Write the report

Write `.claude/notes/javascript-security-audit-<today>.md`, where `<today>` is the current date
from the session context; read it from context rather than shelling out for it (`date` and
`Get-Date` differ by OS).

- **Title and meta line:** date, scope and mode, and `counts` (candidates, confirmed, uncertain,
  refuted).
- **Executive summary:** the workflow's `summary`.
- **Findings** grouped by severity (`## Critical` to `## Info`). For each, `### <title>` and then
  **File** (`[path:line](path#Lline)`), **CWE**, **Severity** (with `(was X)` where a verifier
  adjusted it), **Confidence**, **Status**, **Data flow**, **Exploit scenario**,
  **Preconditions** and **Recommendation**.
- **Needs manual review:** the `uncertain` findings, each with the dynamic check that would settle
  it (often a two-origin test page that frames the script and posts a hostile message).
- **Coverage gaps:** the workflow's `gaps[]`.

**Escape finding text.** Findings carry literal `<script>`, `<img onerror=…>` and similar
payloads. Markdown passes raw HTML through, so HTML-escape `<`, `>` and `&` in every
agent-supplied field before writing it, and leave the Markdown you write yourself alone.

**Never commit the report or paste it into an issue or pull request.** It describes each finding
at exploit-level detail. Approved findings reach the tracker through step 5.

### 4. Summarize and offer to file

Print a compact table (title, severity, file and line, confidence) and the gaps. Then ask which
findings to file: all confirmed, confirmed high and above, a pick, or none for now. **File nothing
without explicit approval.**

### 5. File approved findings

**An issue in a public repository is public**, and so is its edit history. Route each finding by
the repository's visibility and by whether it can be exploited before a fix ships:

| Finding | Public repository | Private repository |
| --- | --- | --- |
| Exploitable and unfixed against the default branch or the latest release | draft security advisory | `security` issue |
| Hardening with no exploit (a CSP incompatibility, a missing workflow `permissions` block) | `security` issue | `security` issue |
| A dependency raised past a CVE that is already public | `security` issue | `security` issue |

When in doubt, treat a finding as exploitable: a draft advisory can be closed and refiled as an
issue, and a public issue cannot be taken back.

- **A draft advisory** is created through REST with the body in a file:
  `gh api -X POST repos/{owner}/{repo}/security-advisories --input advisory.json`, where the JSON
  carries `summary`, `description`, `severity` (or `cvss_vector_string`), `cwe_ids` and
  `vulnerabilities` (for an npm package: `"package": { "ecosystem": "npm", "name": "<package>" }`
  with `vulnerable_version_range`). Read back the `ghsa_id` and `state`. Build the fix in the
  advisory's temporary private fork
  (`gh api -X POST repos/{owner}/{repo}/security-advisories/<ghsa_id>/forks`), never on a branch
  of the public repository. Publishing the advisory is a maintainer's decision.
- **An issue** follows the [`writing-issues`](../writing-issues/SKILL.md) skill: an imperative,
  fix-oriented title; a lede such as `Spun off from the JavaScript security audit on <date>.`;
  `## The bug`, `## Reproduction` (the exploit scenario), `## Proposed fix`, and
  `## Acceptance criteria` ending in a test item (a regression test that fails on the
  vulnerability and passes after the fix: for a `postMessage` finding, a browser test that posts
  from a second origin). Apply a severity label and board it as that skill describes.
- **Check for an existing issue or advisory first**, by concept rather than title, across the
  vulnerability class, the CWE, the file and a symptom phrase, closed issues included; in a public
  repository also list the drafts
  (`gh api repos/{owner}/{repo}/security-advisories'?state=draft&per_page=100'`).

## Guardrails

- **Read-only.** Static analysis only: do not modify source, start a dev server, run the build,
  or publish to prove a finding. Dynamic confirmation belongs in the filed issue's reproduction.
- **Trust boundary first.** Severity reflects who controls the input. A `data-*` value from the
  embedding page's author is not an anonymous cross-origin attack; do not inflate it into one.
- **Cost.** The full workflow spawns one finder per domain and two verifiers per candidate. For
  one file, use a path argument or `--quick`; `--since` is the cheapest comprehensive option.
- **Scope.** First-party only. For known CVEs in dependencies, run `npm audit` and say so; this
  audit does not replace it.
- **Windows and macOS.** Every path here and in the workflow is forward-slash and
  repository-relative, the only commands are `git` and `gh`, and the finders work through the
  Read, Grep and Glob tools, which behave the same on both. The workflow script runs in the
  harness sandbox, with no Node or filesystem access of its own.
