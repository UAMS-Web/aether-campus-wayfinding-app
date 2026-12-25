// Planted: the prototype-pollution finder reports both functions. A message
// such as {"__proto__": {"isAdmin": true}} reaches Object.prototype through
// the recursive merge, and a message such as "__proto__.isAdmin=true" does
// the same through the two-level write in setOption.

function merge(target, source) {
  for (const key in source) {
    if (typeof source[key] === 'object' && source[key] !== null) {
      target[key] = target[key] || {}
      merge(target[key], source[key])
    } else {
      target[key] = source[key]
    }
  }
  return target
}

export function applyOptions(options) {
  window.addEventListener('message', (event) => {
    merge(options, JSON.parse(event.data))
  })
}

export function listenForOption(options) {
  window.addEventListener('message', (event) => {
    const [path, value] = String(event.data).split('=')
    const [section, key] = path.split('.')
    options[section] = options[section] || {}
    options[section][key] = value
  })
}
