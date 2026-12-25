// Safe: the dom-injection finder reports nothing here. Page data is written
// as text, a script URL must be https on an allowed host, and no code is
// built from a string.

const ALLOWED_HOSTS = new Set(['cdn.example.org'])

export function showQuery(el) {
  const params = new URLSearchParams(window.location.search)
  const p = document.createElement('p')
  p.textContent = `Results for ${params.get('q') ?? ''}`
  el.replaceChildren(p)
}

export function loadPlugin(name) {
  const url = new URL(`https://cdn.example.org/plugins/${encodeURIComponent(name)}.js`)
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.host)) {
    return
  }
  const script = document.createElement('script')
  script.src = url.href
  document.head.appendChild(script)
}

const FORMULAS = {
  double: (value) => value * 2,
  half: (value) => value / 2,
}

export function runFormula(el) {
  const compute = FORMULAS[el.dataset.formula]
  return compute ? compute(Number(el.value)) : Number.NaN
}
