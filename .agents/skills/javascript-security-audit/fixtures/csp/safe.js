// Safe: the csp finder reports nothing here. Every behavior is a function
// reference or a property write, which a strict policy allows.

export function scheduleResize(resizeFrame) {
  setTimeout(resizeFrame, 50)
}

export function boot(initFrame) {
  initFrame()
}

export function setHeight(el, height, resizeFrame) {
  el.style.height = `${height}px`
  el.addEventListener('load', resizeFrame)
}
