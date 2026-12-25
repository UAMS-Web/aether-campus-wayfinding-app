// Transport is injected so route planning and campus data stay outside the engine.
export class RouteError extends Error {
  constructor(reason, message) {
    super(message)
    this.reason = reason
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

export function createEngine({endpoint, request = fetch}) {
  return {
    async route({from, to, stepFree = false}, signal) {
      if (!text(from) || !text(to) || typeof stepFree !== 'boolean')
        throw new RouteError('invalid_request','Choose a start and destination.')
      from = from.trim()
      to = to.trim()
      if (from === to) throw new RouteError('same_place','Choose two different places.')
      const url = new URL(endpoint)
      url.search = new URLSearchParams({from, to})
      if (stepFree) url.searchParams.set('step_free','1')
      try {
        const response = await request(url, {signal})
        const body = await response.json()
        if (body?.status === 'failed' && text(body.reason) && text(body.message))
          throw new RouteError(body.reason,body.message)
        if (response.ok && body?.status === 'ok' && validRoute(body.route,from,to,stepFree))
          return body.route
      } catch (error) {
        if (signal?.aborted || error instanceof RouteError) throw error
      }
      throw new RouteError('unreachable','Directions are unavailable right now. Please try again.')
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

/** Connect to the versioned places and route endpoints under one action URL. */
export function createServerEngine({base, request = fetch, timeout = 10000}) {
  const root = new URL(base)
  const loopback = root.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(root.hostname)
  if ((!loopback && root.protocol !== 'https:') || root.username || root.password || root.search || root.hash)
    throw new TypeError('Use an HTTPS action URL or local test server.')
  if (!root.pathname.endsWith('/')) root.pathname += '/'
  const blockedUntil = new Map()

  async function load(url, {signal} = {}) {
    const key = url.pathname
    if (blockedUntil.get(key) > Date.now())
      throw new RouteError('rate_limited','Too many requests. Please wait before trying again.')
    const controller = new AbortController()
    const stop = () => controller.abort()
    if (signal?.aborted) throw signal.reason
    signal?.addEventListener('abort', stop, {once:true})
    const timer = setTimeout(stop, timeout)
    try {
      const response = await request(url, {
        signal:controller.signal, cache:'no-store', credentials:'omit', redirect:'error'
      })
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After'))
        blockedUntil.set(key, Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds : 60)*1000)
      }
      const body = await response.json()
      if (body?.version !== 1)
        throw new RouteError('version','This server uses an unsupported format. Check the campus settings.')
      if (body.status === 'failed' && text(body.reason) && text(body.message))
        throw new RouteError(body.reason,body.message)
      if (!response.ok || body.status !== 'ok') throw Error()
      return body
    } catch (error) {
      if (signal?.aborted) throw signal.reason
      if (error instanceof RouteError) throw error
      throw new RouteError('unreachable','Cannot reach the campus service. Check the connection and try again.')
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort',stop)
    }
  }

  const engine = createEngine({
    endpoint:new URL('route',root),
    request:async (url,options) => Response.json(await load(url,options))
  })
  return {
    ...engine,
    async places(signal) {
      const {places} = await load(new URL('places',root),{signal})
      if (!Array.isArray(places) || !places.every(p=>text(p?.id) && p.id === p.id.trim() && text(p.title)) ||
          new Set(places.map(p=>p.id)).size !== places.length)
        throw new RouteError('directory','The campus directory could not be read.')
      return places
    }
  }
}
