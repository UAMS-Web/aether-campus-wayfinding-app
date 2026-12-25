// Planted: the dom-injection finder reports each function in this file.
// Page data reaches an HTML sink, a script URL and a code constructor.

export function showQuery(el) {
  const params = new URLSearchParams(window.location.search)
  el.innerHTML = '<p>Results for ' + params.get('q') + '</p>'
}

export function loadPlugin() {
  const script = document.createElement('script')
  script.src = window.location.hash.slice(1)
  document.head.appendChild(script)
}

export function runFormula(el) {
  const compute = new Function('value', 'return ' + el.dataset.formula)
  return compute(Number(el.value))
}
