// Planted: the csp finder reports each line marked below. Under a policy
// with no 'unsafe-inline' and no 'unsafe-eval', each one is blocked, so
// the script only works on a page that weakens its policy for it.

export function scheduleResize() {
  setTimeout('window.resizeFrame()', 50) // string evaluated as code
}

export function boot() {
  const script = document.createElement('script')
  script.textContent = 'window.initFrame()' // inline script
  document.head.appendChild(script)
}

export function setHeight(el, height) {
  el.setAttribute('style', 'height:' + height + 'px') // inline style attribute
  el.setAttribute('onload', 'window.resizeFrame()') // inline event handler
}
