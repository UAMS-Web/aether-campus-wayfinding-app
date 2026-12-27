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

/** A place's category as {slug, title}, or null. One with only a slug or only a title uses it for both. */
export function placeCategory(place) {
  const {slug, title} = place?.category ?? {}
  const known = [slug, title].filter(text)
  return known.length ? {slug:known[0], title:known.at(-1)} : null
}

/** The categories the places are in, each once, by title. */
export function placeCategories(places) {
  const found = new Map()
  for (const category of places.map(placeCategory)) if (category && !found.has(category.slug)) found.set(category.slug, category)
  return [...found.values()].sort((a, b) => a.title.localeCompare(b.title))
}

// Text as it is compared: without case, accents, curly apostrophes, long dashes or extra space.
const letters = {ø:'o', ł:'l', đ:'d', æ:'ae', œ:'oe', ß:'ss', ς:'σ'}
const fold = value => text(value) ?
  value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[øłđæœßς]/g,c=>letters[c])
    .replace(/[‘’ʼ]/g,"'").replace(/[\u2010-\u2015\u2212]/g,'-').trim().replace(/\s+/g,' ') : ''

/**
 * The places holding every word of `search` in their title, category or floor, and in the category with
 * the slug `category` when one is given. Matches on the title alone come first; the list's order is kept otherwise.
 */
export function searchPlaces(places, {search = '', category = ''} = {}) {
  const phrase = fold(search), words = phrase.split(' ')
  const ranked = [[], [], [], []]
  for (const place of places) {
    const own = placeCategory(place)
    if (category && own?.slug !== category) continue
    const title = fold(place.title), fields = [title, fold(own?.title), fold(place.floor)]
    if (!words.every(word => fields.some(field => field.includes(word)))) continue
    const rank = title.includes(phrase) ? 0 : words.every(word => title.includes(word)) ? 1 :
      fields.some(field => field.includes(phrase)) ? 2 : 3
    ranked[rank].push(place)
  }
  return ranked.flat()
}

/**
 * The id of the place a scanned code marks. The value is the full page address a printed code holds, on the
 * same server as `server`; its last part is the code. `anchors` loads the codes in use as [{code, place}].
 * The scanned value stays on the phone: an address from elsewhere is refused before the list is loaded.
 */
export async function placeFromCode(value, {server, anchors}) {
  const {origin, protocol} = new URL(server)
  let address
  try { address = new URL(value) } catch {}
  if (address?.origin !== origin || address.protocol !== protocol || address.username || address.password)
    throw new RouteError('foreign_code','This code is not from this campus. Choose your start from the list.')
  const code = address.pathname.split('/').filter(Boolean).at(-1)?.toLowerCase()
  const match = (await anchors()).find(anchor => anchor.code.toLowerCase() === code)
  if (!match) throw new RouteError('unknown_code','This code is not in use. Choose your start from the list.')
  return match.place
}

/** Connect to the versioned places, codes and route endpoints under one action URL. */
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
  async function anchors(signal) {
    const {anchors} = await load(new URL('anchors',root),{signal})
    if (!Array.isArray(anchors) || !anchors.every(a=>text(a?.code) && text(a.place)) ||
        new Set(anchors.map(a=>a.code.toLowerCase())).size !== anchors.length)
      throw new RouteError('codes','The list of codes could not be read. Choose your start from the list.')
    return anchors
  }
  return {
    ...engine,
    anchors,
    placeFromCode:(value,signal) => placeFromCode(value,{server:root,anchors:()=>anchors(signal)}),
    async places(signal) {
      const {places} = await load(new URL('places',root),{signal})
      if (!Array.isArray(places) || !places.every(p=>text(p?.id) && p.id === p.id.trim() && text(p.title)) ||
          new Set(places.map(p=>p.id)).size !== places.length)
        throw new RouteError('directory','The campus directory could not be read.')
      return places
    }
  }
}
