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
