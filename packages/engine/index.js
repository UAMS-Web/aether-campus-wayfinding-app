// Transport is injected so route planning and campus data stay outside the engine.
export const CONTRACT_VERSION = 1

export class RouteError extends Error {
  constructor(reason, message, retryAfter) {
    super(message)
    this.reason = reason
    if (retryAfter !== undefined) this.retryAfter = retryAfter
  }
}

const text = value => typeof value === 'string' && value.trim().length > 0
const count = value => Number.isSafeInteger(value) && value >= 0
const validPoint = point => Array.isArray(point) && point.length === 2 &&
  point.every((n,i) => Number.isFinite(n) && Math.abs(n) <= (i ? 90 : 180))
const validEnd = (end,id) => end?.id === id && text(end.title) &&
  validPoint([end.lng,end.lat]) && [end.entrance,end.arrival].every(v => v === null || typeof v === 'string')

function validRoute(route, from, to, stepFree) {
  const points = route?.geometry?.coordinates
  return validEnd(route?.from,from) && validEnd(route?.to,to) &&
    route.step_free === stepFree && count(route.distance) && count(route.duration) &&
    text(route.summary) && Array.isArray(route.notes) && route.notes.every(text) &&
    route.geometry.type === 'LineString' && Array.isArray(points) && points.length > 0 &&
    points.every(validPoint) && Array.isArray(route.steps) && route.steps.length > 0 &&
    route.steps.every(s => text(s?.instruction) && count(s.meters)) &&
    route.steps.reduce((m,s) => m + s.meters,0) === route.distance
}

const optional = value => value === null || value === undefined || typeof value === 'string'
const validPlace = place => text(place?.id) && text(place.title) && optional(place.floor) &&
  optional(place.category?.title)

function retryAfter(response) {
  const seconds = Number(response.headers?.get('Retry-After') ?? NaN)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined
}

// `endpoint` is the route URL. `placesEndpoint` is the place list's URL, and
// `site` names the site on a host that serves more than one campus.
export function createEngine({endpoint, placesEndpoint, site, request = fetch, timeout = 15000}) {
  // Resolve with the body of an accepted answer, or throw a RouteError.
  async function ask(address, parameters, signal, accept) {
    const url = new URL(address)
    url.search = new URLSearchParams(site ? {...parameters, site} : parameters)
    // Race the request too: a transport may ignore the signal.
    const stop = new AbortController()
    const abort = () => stop.abort()
    signal?.addEventListener('abort',abort)
    if (signal?.aborted) abort()
    const timer = setTimeout(abort,timeout)
    const stopped = new Promise((_,reject) => {
      const fail = () => reject(signal?.reason ?? new Error('Timed out'))
      if (stop.signal.aborted) fail()
      else stop.signal.addEventListener('abort',fail)
    })
    const answer = async () => {
      const response = await request(url, {signal: stop.signal})
      return {response, body: await response.json()}
    }
    try {
      const {response, body} = await Promise.race([answer(), stopped])
      const known = body?.status === 'ok' || body?.status === 'failed'
      if (known && body.version !== CONTRACT_VERSION)
        throw new RouteError('unsupported_version',
          'This campus server uses a version this app does not support. Check for an app update.')
      if (body?.status === 'failed' && text(body.reason) && text(body.message))
        throw new RouteError(body.reason,body.message,retryAfter(response))
      if (response.ok && body?.status === 'ok') {
        const result = accept(body)
        if (result) return result
      }
    } catch (error) {
      if (signal?.aborted || error instanceof RouteError) throw error
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort',abort)
    }
    throw new RouteError('unreachable','The campus server cannot be reached right now. Please try again.')
  }

  return {
    async places(signal) {
      return ask(placesEndpoint, {}, signal, ({places}) =>
        Array.isArray(places) && places.every(validPlace) && places)
    },
    async route({from, to, stepFree = false}, signal) {
      if (!text(from) || !text(to) || typeof stepFree !== 'boolean')
        throw new RouteError('invalid_request','Choose a start and destination.')
      from = from.trim()
      to = to.trim()
      if (from === to) throw new RouteError('same_place','Choose two different places.')
      const parameters = stepFree ? {from, to, step_free:'1'} : {from, to}
      return ask(endpoint, parameters, signal, ({route}) =>
        validRoute(route,from,to,stepFree) && route)
    }
  }
}

export function directions(route) {
  let index = 0
  const last = route.steps.length - 1
  if (last < 0) throw new RangeError('Missing route steps')
  return {
    get index() { return index },
    get step() { return route.steps[index] },
    get finished() { return index === last },
    next() { index = Math.min(index + 1,last) },
    back() { index = Math.max(0,index - 1) }
  }
}
