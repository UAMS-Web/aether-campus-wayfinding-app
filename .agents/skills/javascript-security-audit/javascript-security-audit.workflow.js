export const meta = {
  name: 'javascript-security-audit',
  description: "Fan out security finders across JavaScript domains for the repository's first-party code, adversarially verify each finding against who controls the input, then dedup and severity-rank the confirmed set.",
  phases: [
    { title: 'Find', detail: 'one agent per security domain sweeps the scope' },
    { title: 'Verify', detail: 'two adversarial lenses (sink + reach) refute each finding' },
    { title: 'Triage', detail: 'dedup, re-rank, completeness critic' },
  ],
}

// ---------------------------------------------------------------------------
// Scope (passed by the javascript-security-audit skill via Workflow args)
//   args.mode       : 'full' | 'paths' | 'diff'
//   args.files      : string[] of first-party paths to focus on (paths/diff modes)
//   args.baseRef    : git ref the diff was taken against (diff mode, for the prose)
//   args.firstParty : string[] of first-party paths for the full sweep; the default
//                     below is the layout of a small npm package
// The domains' search patterns and fixtures live in the skill's SKILL.md, which each
// finder reads, so this script and the skill cannot drift apart on them.
// ---------------------------------------------------------------------------
const mode = (args && args.mode) || 'full'
const files = (args && args.files) || []
const baseRef = (args && args.baseRef) || 'main'

const DEFAULT_FIRST_PARTY = ['src/', 'scripts/', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', '.npmrc', '.github/workflows/', '.github/actions/']
const FIRST_PARTY = args && Array.isArray(args.firstParty) && args.firstParty.length ? args.firstParty : DEFAULT_FIRST_PARTY

const SKILL_FILE = '.claude/skills/javascript-security-audit/SKILL.md'

const scopeDescription =
  mode === 'diff'
    ? `Files changed on this branch vs \`${baseRef}\` (first-party only). Audit these and follow their data flow into related first-party code:\n${files.map((f) => '- ' + f).join('\n')}`
    : mode === 'paths'
      ? `Restrict the audit to these paths (and code they call into):\n${files.map((f) => '- ' + f).join('\n')}`
      : `Full first-party sweep. In scope:\n${FIRST_PARTY.map((f) => '- ' + f).join('\n')}\nExplicitly OUT of scope: \`node_modules/\`, \`.claude/\`, \`.agents/\`, \`.cursor/\`, and build output (\`dist/\`, \`build/\`, \`coverage/\`) unless that output is committed and published.`

// ---------------------------------------------------------------------------
// Shared context: the trust model every finder and verifier reasons from.
// ---------------------------------------------------------------------------
const SHARED_CONTEXT = `APP UNDER TEST: the repository's own first-party JavaScript: browser scripts, Node build and release scripts, package.json and its lockfile, and the GitHub Actions workflows. Read package.json for the runtime (browser, Node or both), the build tool and the published files.

TRUST BOUNDARIES: decide WHO controls each input before you rate severity:
- ANOTHER ORIGIN'S WINDOW: any page can frame this page, be framed by it, or open it, and send it messages. MessageEvent.data from a listener that does not check event.origin with an exact comparison is attacker-controlled with no account and no click beyond a visit. Highest concern.
- WHOEVER WRITES A LINK: location.search, location.hash, document.referrer and window.name are chosen by whoever built the URL or the page that navigated here. High concern.
- THE PAGE AUTHOR WHO EMBEDS THE SCRIPT: data-* attributes, constructor options and the host page's markup are configuration from the site that chose to load the script. A value from there reaching a sink is the author's choice, not an attack, unless the author's page copies visitor input into it. Low concern by design.
- MAINTAINER AND CI: build scripts, the lockfile and workflows run with the repository's tokens. The finding is a path by which someone outside that circle (a pull request, an issue title, a dependency's install script) gets into them.
A value read back from storage, or from an endpoint on its own origin, is only as trusted as whoever first wrote the data, not the code that stored or served it.

NO ATTACKER NEEDED: a hardening or hygiene finding (a Content Security Policy incompatibility, a committed secret, a supply-chain gap, a workflow's permissions, action pin or missing provenance, something sensitive posted to "*") has no attacker-controlled source. Test it against the domain's definition in SKILL.md, never refute it for lack of an actor, and keep its severity honest.

FALSE-POSITIVE TRAPS: do NOT report these unless you prove the protection is bypassed:
- textContent, createTextNode, and setAttribute on a non-URL, non-event attribute do not parse HTML.
- el.style.<property> = and el.style.setProperty() are allowed by a strict Content Security Policy; only a style ATTRIBUTE or inline <style> needs 'unsafe-inline'.
- An origin check is real only when it compares event.origin with === (or Set.has) against an exact origin string. includes(), startsWith(), endsWith(), indexOf() and a regex without anchors are bypassable and are NOT protections.
- A URL is validated only by parsing it (new URL) and allowlisting the protocol; a string test for "javascript:" is not a protection.
- A secret that is a placeholder or authenticates nowhere is informational at most.

METHOD: read whole functions and trace data flow source to sink; don't judge from a single line. Use Grep/Glob to sweep the scope for every instance of the class. Work entirely through the Read / Grep / Glob tools (they behave identically on Windows and macOS, and forward-slash paths work on both): do NOT depend on OS-specific shell commands. READ-ONLY: do not modify files, install anything, run the build, or start a server.`

// ---------------------------------------------------------------------------
// Domains. Each key matches a `### \`<key>\`` heading in SKILL.md, which holds the
// patterns to search for, what a finding is, and the fixture pair.
// ---------------------------------------------------------------------------
const DOMAINS = [
  { key: 'post-message', title: 'Cross-window messaging (postMessage origin and source checks)', cwe: 'CWE-346 / CWE-345' },
  { key: 'dom-injection', title: 'DOM injection and XSS', cwe: 'CWE-79 / CWE-94 / CWE-95' },
  { key: 'csp', title: 'Content Security Policy compatibility', cwe: 'hardening; CWE-95 where a string is evaluated' },
  { key: 'prototype-pollution', title: 'Prototype pollution and unsafe parsing of message data', cwe: 'CWE-1321 / CWE-20' },
  { key: 'secrets', title: 'Committed secrets', cwe: 'CWE-798 / CWE-540' },
  { key: 'supply-chain', title: 'Supply chain: lockfile, install scripts, ranges, license', cwe: 'CWE-1357 / CWE-829' },
  { key: 'actions', title: 'GitHub Actions workflows that build and publish', cwe: 'CWE-78 / CWE-829 / CWE-250' },
]

// ---------------------------------------------------------------------------
// Structured-output schemas
// ---------------------------------------------------------------------------
const SEVERITY = ['critical', 'high', 'medium', 'low', 'info']

const FINDINGS_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Imperative, specific. e.g. "Check event.origin before acting on resize messages"' },
          file: { type: 'string', description: 'Repo-relative path of the sink' },
          line: { type: 'integer', description: 'Best-effort line of the sink (0 if unknown)' },
          severity: { type: 'string', enum: SEVERITY },
          cwe: { type: 'string' },
          summary: { type: 'string', description: 'What is wrong and why it matters, 1-2 sentences' },
          dataFlow: { type: 'string', description: 'source -> ... -> sink trace with file:line steps' },
          exploitScenario: { type: 'string', description: 'Concrete attacker steps for a realistic actor' },
          preconditions: { type: 'string', description: 'What must be true: which tier controls the input, how the script is embedded' },
          recommendation: { type: 'string', description: 'Fix direction (no need to write the patch)' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['title', 'file', 'severity', 'summary', 'dataFlow', 'exploitScenario', 'recommendation', 'confidence'],
        additionalProperties: false,
      },
    },
  },
  required: ['findings'],
  additionalProperties: false,
}

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['confirmed', 'refuted', 'uncertain'] },
    adjustedSeverity: { type: 'string', enum: SEVERITY },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    sinkAnalysis: { type: 'string', description: 'Does the tainted data reach a dangerous sink un-neutralized? Cite the code you read.' },
    reachability: { type: 'string', description: 'Exactly who can send or write the input, and under what preconditions.' },
    falsePositiveReason: { type: 'string', description: 'If refuted, the specific protection or trust boundary that defeats it.' },
    notes: { type: 'string' },
  },
  required: ['status', 'adjustedSeverity', 'confidence', 'sinkAnalysis', 'reachability'],
  additionalProperties: false,
}

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '2-4 sentence executive summary' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', enum: SEVERITY },
          status: { type: 'string', enum: ['confirmed', 'uncertain'] },
          domain: { type: 'string' },
          file: { type: 'string' },
          line: { type: 'integer' },
          cwe: { type: 'string' },
          summary: { type: 'string' },
          dataFlow: { type: 'string' },
          exploitScenario: { type: 'string' },
          preconditions: { type: 'string' },
          recommendation: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['title', 'severity', 'status', 'file', 'summary', 'recommendation'],
        additionalProperties: false,
      },
    },
    gaps: { type: 'array', items: { type: 'string' }, description: 'Surfaces under-covered or needing manual/dynamic testing' },
  },
  required: ['summary', 'findings', 'gaps'],
  additionalProperties: false,
}

// ---------------------------------------------------------------------------
// Prompt builders
// ---------------------------------------------------------------------------
function findPrompt(d) {
  return `You are a senior application security engineer performing a STATIC audit of JavaScript code.

${SHARED_CONTEXT}

SCOPE:
${scopeDescription}

YOUR DOMAIN: ${d.title} (${d.cwe})

FIRST, read \`${SKILL_FILE}\` with the Read tool: its "Trust model" section, and under "Domains" the section headed \`${d.key}\`. That section lists the patterns to search for and states what a finding is in this domain. Its fixtures (under \`.claude/skills/javascript-security-audit/fixtures/${d.key}/\`) are examples only: do NOT report them, and do not count them as part of the scope.

TASK:
1. Grep the scope for every pattern the section lists, and any other form of the same class you know.
2. For each hit, read the whole function and trace the data from its source to the sink. A pattern hit is a place to look, not a finding.
3. For an injection or messaging finding, report ONLY where you can name (a) a concrete source, (b) a concrete dangerous sink or weakened control, and (c) a realistic actor from the trust model who controls the source. For a hardening or hygiene finding (NO ATTACKER NEEDED above), report what meets the section's definition. Rate severity by impact AND trust tier. Set confidence honestly. An empty findings array is a perfectly good answer for a clean domain.

Return via the StructuredOutput schema.`
}

const LENSES = [
  {
    key: 'sink',
    instruction:
      'SINK ANALYSIS. Open the cited file(s) and determine whether the input actually reaches the sink un-neutralized. Check for an exact origin comparison, textContent or a non-HTML sink, a parsed and protocol-allowlisted URL, a sanitizer applied to the exact value that reaches the sink, an own-key allowlist or a prototype-free target, or an env read with no literal fallback. A protection covers only its own gap: an origin check does not answer a missing event.source check. If a real protection stands between source and sink, set status=refuted and name it; a bypassable check (includes/startsWith on an origin, a string test for "javascript:") is NOT a protection.',
  },
  {
    key: 'reach',
    instruction:
      "REACHABILITY ANALYSIS. Determine exactly who controls the input: another origin's window, whoever writes a link, the page author who embeds the script, or only the maintainer and CI. Find where the code is actually called and whether the listener or sink is registered in the shipped build (check package.json exports, the published files and the entry point). Except for a NO ATTACKER NEEDED finding, if only the page author or the maintainer controls it by design, set status=refuted or downgrade adjustedSeverity; if another origin or a link author reaches it, confirm reachability. For a workflow, determine whether a pull request or issue from outside the repository can trigger the job.",
  },
]

function verifyPrompt(f, d, lens) {
  return `You are an ADVERSARIAL security reviewer. Your job is to REFUTE the finding below: assume it is WRONG until the actual code proves otherwise. A plausible-sounding finding that the code already defends, or that only a trusted tier can trigger, is a false positive and must be refuted or downgraded.

${SHARED_CONTEXT}

The domain's definition of a finding is in \`${SKILL_FILE}\`, under "Domains", section \`${d.key}\`; read it.

FINDING UNDER REVIEW (domain: ${d.title}):
${JSON.stringify(f, null, 2)}

YOUR LENS: ${lens.key}:
${lens.instruction}

Open the cited file(s) and any callers yourself; do NOT trust the finding's claims. Then return a verdict:
- status=refuted: the data is neutralized before the sink, the sink is not actually dangerous, or no untrusted actor controls the input of a finding that needs one (give the specific reason in falsePositiveReason).
- status=confirmed: the vulnerability is real and exploitable essentially as described.
- status=uncertain: genuinely undecidable by static analysis alone (say what dynamic check would settle it, such as a two-origin test page).
Set adjustedSeverity to the REAL impact given the trust tier (a page-author-only value is not an anonymous cross-origin critical). Return via the schema.`
}

function synthPrompt(reviewed) {
  return `You are the security lead compiling the FINAL audit report for this repository's first-party JavaScript.

${SHARED_CONTEXT}

ADVERSARIALLY-VERIFIED FINDINGS (confirmed + uncertain only; refuted ones were already dropped):
${JSON.stringify(reviewed, null, 2)}

TASKS:
1. DEDUPLICATE: merge findings with the same root cause or same file:line into one; keep the clearest description and the union of their evidence. A single eval() is often both a dom-injection and a csp finding: keep one, at the higher severity, and say it covers both.
2. RE-RANK severity holistically and consistently (impact x exploitability x trust tier). A cross-origin or link-reachable issue outranks an equivalent page-author-only one.
3. Ensure each final finding carries: title, severity, status (confirmed|uncertain), domain, file, line, cwe, summary, dataFlow, exploitScenario, preconditions, recommendation, confidence.
4. COMPLETENESS CRITIC: in gaps[], list surfaces or domains that look under-covered, or that only a dynamic test (a browser loading the script under a strict policy, a second origin posting messages) can settle.
5. Write a 2-4 sentence executive summary.

Order findings severity-first (critical to info). Return via the schema.`
}

// ---------------------------------------------------------------------------
// Verdict consensus across the two lenses
// ---------------------------------------------------------------------------
function consensus(verdicts, severity) {
  const v = verdicts.filter(Boolean)
  // Neither verifier answered: keep the finder's severity, so a critical candidate is not buried.
  if (!v.length) return { status: 'uncertain', adjustedSeverity: severity, confidence: 'low' }
  // A confident refutation from either lens kills the finding.
  const hardRefute = v.find((x) => x.status === 'refuted' && x.confidence !== 'low')
  if (hardRefute) return hardRefute
  // Otherwise prefer a confirmation. The reach lens weighs who controls the input, so where it
  // confirms, its severity stands; LENSES order makes it the second verdict.
  const reach = verdicts[1]
  if (reach && reach.status === 'confirmed') return reach
  const confirmed = v.find((x) => x.status === 'confirmed')
  if (confirmed) return confirmed
  // No confirm, no hard refute: uncertain (surface for manual review, don't drop).
  const softRefute = v.find((x) => x.status === 'refuted')
  return softRefute ? { ...softRefute, status: 'uncertain' } : v[0]
}

function slim(f) {
  return {
    title: f.title,
    domain: f.domain,
    file: f.file,
    line: f.line || 0,
    cwe: f.cwe || '',
    severity: f.verdict ? f.verdict.adjustedSeverity : f.severity,
    status: f.verdict ? f.verdict.status : 'confirmed',
    summary: f.summary,
    dataFlow: f.dataFlow,
    exploitScenario: f.exploitScenario,
    preconditions: f.preconditions || '',
    recommendation: f.recommendation,
    confidence: f.verdict ? f.verdict.confidence : f.confidence,
    sinkAnalysis: f.verdict ? f.verdict.sinkAnalysis : '',
    reachability: f.verdict ? f.verdict.reachability : '',
  }
}

// ---------------------------------------------------------------------------
// Run: pipeline find -> verify per domain (no barrier), then a single triage pass.
// ---------------------------------------------------------------------------
log(`JavaScript security audit: mode=${mode}, ${DOMAINS.length} domains, 2-lens adversarial verification`)

const missed = []

const perDomain = await pipeline(
  DOMAINS,
  (d) => agent(findPrompt(d), { label: `find:${d.key}`, phase: 'Find', schema: FINDINGS_SCHEMA }),
  (review, d) => {
    // A finder that died is not a clean domain.
    if (!review || !review.findings) {
      missed.push(d.key)
      return []
    }
    const findings = review.findings
    if (!findings.length) return []
    log(`${d.key}: ${findings.length} candidate(s), verifying`)
    return parallel(
      findings.map((f, i) => () =>
        parallel(
          LENSES.map((lens) => () =>
            agent(verifyPrompt(f, d, lens), { label: `verify:${d.key}:${i}:${lens.key}`, phase: 'Verify', schema: VERDICT_SCHEMA }),
          ),
        ).then((verdicts) => ({ ...f, domain: d.key, verdict: consensus(verdicts, f.severity) })),
      ),
    )
  },
)

// A stage that throws leaves its domain's slot empty: that domain was not audited either.
DOMAINS.forEach((d, i) => {
  if (!perDomain[i]) missed.push(d.key)
})

const all = perDomain.flat().filter(Boolean)
const confirmed = all.filter((f) => f.verdict.status === 'confirmed')
const uncertain = all.filter((f) => f.verdict.status === 'uncertain')
const refutedCount = all.filter((f) => f.verdict.status === 'refuted').length

log(`Verified: ${confirmed.length} confirmed, ${uncertain.length} uncertain, ${refutedCount} refuted`)

const reviewed = [...confirmed, ...uncertain].map(slim)
const counts = { candidates: all.length, confirmed: confirmed.length, uncertain: uncertain.length, refuted: refutedCount }

const missedGaps = missed.map((key) => `NOT AUDITED: the ${key} finder failed; run the audit again for that domain.`)

// Nothing survived verification: return a clean bill without spending a triage agent.
if (!reviewed.length) {
  return {
    summary: missed.length
      ? `Incomplete audit: no findings survived, but these domains were not searched: ${missed.join(', ')}.`
      : 'No findings survived adversarial verification across the audited scope.',
    findings: [],
    gaps: [...missedGaps, 'Static-only pass; a browser test that loads the script under a strict Content Security Policy and posts messages from a second origin is recommended as a follow-up.'],
    counts,
    mode,
  }
}

phase('Triage')
const report = await agent(synthPrompt(reviewed), { label: 'triage:synthesize', phase: 'Triage', schema: REPORT_SCHEMA })

// Defensive fallback if the triage agent dies on a terminal error.
if (!report) {
  return {
    summary: 'Triage agent unavailable; returning verified findings without synthesis.',
    findings: reviewed.map((f) => ({ ...f, status: f.status === 'uncertain' ? 'uncertain' : 'confirmed' })),
    gaps: [...missedGaps, 'Triage/dedup pass did not run: review findings for duplicates manually.'],
    counts,
    mode,
  }
}

return { ...report, gaps: [...missedGaps, ...report.gaps], counts, mode }

// cspell:ignore bypassable dedup exploitability
