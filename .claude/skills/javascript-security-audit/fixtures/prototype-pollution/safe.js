// Safe: the prototype-pollution finder reports nothing here. The message is
// parsed inside a try, only named keys of the expected type are copied, and
// the copy has no prototype to reach.

const ALLOWED = { height: 'number', width: 'number', scrolling: 'boolean' }

export function readOptions(raw) {
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return null
  }
  const options = Object.create(null)
  for (const [key, type] of Object.entries(ALLOWED)) {
    if (Object.hasOwn(data, key) && typeof data[key] === type) {
      options[key] = data[key]
    }
  }
  return options
}
