// Transport is injected so route planning and campus data stay outside the engine.

/**
 * A position as [longitude, latitude], as in GeoJSON, which also allows an elevation.
 * @typedef {[longitude: number, latitude: number, ...elevation: number[]]} Position
 */
/**
 * One end of a route.
 * @typedef {{id: string, title: string, lat: number, lng: number, entrance: string | null, arrival: string | null}} RouteEnd
 */
/**
 * One step. `coordinate` is the index in the route's line where it begins. It is as received, not checked.
 * @typedef {{instruction: string, meters: number, coordinate?: number}} RouteStep
 */
/**
 * A route from the server. `closures` is as received: `closures()` in the map module reads what can be drawn.
 * @typedef {object} Route
 * @property {RouteEnd} from
 * @property {RouteEnd} to
 * @property {boolean} step_free
 * @property {number} distance Meters.
 * @property {number} duration Seconds.
 * @property {string} summary
 * @property {string[]} notes
 * @property {{type: 'LineString', coordinates: Position[]}} geometry
 * @property {RouteStep[]} steps
 * @property {unknown} [closures]
 */
/** @typedef {{slug: string, title: string}} Category */
/**
 * A place in the directory. Only `id` and `title` are checked when it is loaded.
 * @typedef {object} Place
 * @property {string} id
 * @property {string} title
 * @property {string | null} [kind]
 * @property {{slug?: string | null, title?: string | null} | null} [category]
 * @property {string | null} [floor]
 * @property {string[] | null} [keywords] Other names people search for. Add-on v0.4.0 and earlier do not send it.
 * @property {number | null} [lat]
 * @property {number | null} [lng]
 */
/**
 * A printed code and the id of the place it marks.
 * @typedef {{code: string, place: string}} Anchor
 */
/** @typedef {{from: string, to: string, stepFree?: boolean}} Trip */
/** @typedef {(url: URL, options: RequestInit) => Promise<Response>} Request */

/** A failure with a `reason` for code, a `message` for a person and, when the server gives one, its directory page. */
export class RouteError extends Error {
  /**
   * @param {string} reason
   * @param {string} message
   * @param {string | null} [directoryUrl] An absolute web address, or null.
   */
  constructor(reason, message, directoryUrl = null) {
    super(message)
    this.reason = reason
    this.directoryUrl = directoryUrl
  }
}

/** @type {(value: unknown) => value is string} */
const text = value => typeof value === 'string' && value.trim().length > 0

/**
 * An address the server sent, made absolute, or null when it is not a web page's. A person taps it, so nothing else may pass.
 * One without a host is relative to the site, not to the address that was asked.
 * @param {unknown} value
 * @param {URL} from The address that was asked.
 */
function webPage(value, from) {
  if (!text(value)) return null
  try {
    const url = new URL(value,new URL('/',from))
    return ['http:','https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}
/** @type {(value: any) => boolean} */
const count = value => Number.isSafeInteger(value) && value >= 0
/** @type {(point: any) => boolean} */
const validPoint = point => Array.isArray(point) && point.length === 2 &&
  point.every((n,i) => Number.isFinite(n) && Math.abs(n) <= (i ? 90 : 180))
/** @type {(end: any, id: string) => boolean} */
const validEnd = (end,id) => end?.id === id && text(end.title) &&
  validPoint([end.lng,end.lat]) && [end.entrance,end.arrival].every(v => v === null || typeof v === 'string')

/**
 * @param {any} route
 * @param {string} from
 * @param {string} to
 * @param {boolean} stepFree
 * @returns {route is Route}
 */
function validRoute(route, from, to, stepFree) {
  const points = route?.geometry?.coordinates
  /** @type {any[]} */
  const steps = Array.isArray(route?.steps) ? route.steps : []
  return validEnd(route?.from,from) && validEnd(route?.to,to) &&
    route.step_free === stepFree && count(route.distance) && count(route.duration) &&
    text(route.summary) && Array.isArray(route.notes) && route.notes.every(text) &&
    route.geometry.type === 'LineString' && Array.isArray(points) && points.length > 0 &&
    points.every(validPoint) && steps.length > 0 &&
    steps.every(s => text(s?.instruction) && count(s.meters)) &&
    steps.reduce((m,s) => m + s.meters,0) === route.distance
}

/**
 * Ask one route endpoint for routes.
 * @param {{endpoint: string | URL, request?: Request}} options
 */
export function createEngine({endpoint, request = fetch}) {
  return {
    /**
     * @param {Trip} trip
     * @param {AbortSignal} [signal]
     * @returns {Promise<Route>}
     */
    async route({from, to, stepFree = false}, signal) {
      if (!text(from) || !text(to) || typeof stepFree !== 'boolean')
        throw new RouteError('invalid_request','Choose a start and destination.')
      from = from.trim()
      to = to.trim()
      if (from === to) throw new RouteError('same_place','Choose two different places.')
      const url = new URL(endpoint)
      url.search = String(new URLSearchParams({from, to}))
      if (stepFree) url.searchParams.set('step_free','1')
      try {
        const response = await request(url, {signal})
        const body = await response.json()
        if (body?.status === 'failed' && text(body.reason) && text(body.message))
          throw new RouteError(body.reason,body.message,webPage(body.directory_url,url))
        if (response.ok && body?.status === 'ok' && validRoute(body.route,from,to,stepFree))
          return body.route
      } catch (error) {
        if (signal?.aborted || error instanceof RouteError) throw error
      }
      throw new RouteError('unreachable','Directions are unavailable right now. Please try again.')
    }
  }
}

/**
 * Walk through a route's steps one at a time.
 * @param {Pick<Route, 'steps'>} route
 */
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

/**
 * A place's category as {slug, title}, or null. One with only a slug or only a title uses it for both.
 * @param {Partial<Place>} place
 * @returns {Category | null}
 */
export function placeCategory(place) {
  const {slug, title} = place?.category ?? {}
  const known = [slug, title].filter(text)
  return known.length ? {slug:known[0], title:known[known.length - 1]} : null
}

/**
 * The categories the places are in, each once, by title.
 * @param {Partial<Place>[]} places
 * @returns {Category[]}
 */
export function placeCategories(places) {
  /** @type {Map<string, Category>} */
  const found = new Map()
  for (const category of places.map(placeCategory)) if (category && !found.has(category.slug)) found.set(category.slug, category)
  return [...found.values()].sort((a, b) => a.title.localeCompare(b.title))
}

// Text as it is compared: without case, accents, curly apostrophes, long dashes or extra space.
/** @type {Record<string, string>} */
const letters = {ø:'o', ł:'l', đ:'d', æ:'ae', œ:'oe', ß:'ss', ς:'σ'}
/** @type {(value: unknown) => string} */
const fold = value => text(value) ?
  value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[øłđæœßς]/g,c=>letters[c])
    .replace(/[‘’ʼ]/g,"'").replace(/[\u2010-\u2015\u2212]/g,'-').trim().replace(/\s+/g,' ') : ''

/**
 * The places holding every word of `search` in their title, category, floor or other names, and in the category with
 * the slug `category` when one is given. Matches on the title alone come first; the list's order is kept otherwise.
 * @template {Pick<Place, 'title' | 'category' | 'floor' | 'keywords'>} T
 * @param {T[]} places
 * @param {{search?: string, category?: string}} [options]
 * @returns {T[]}
 */
export function searchPlaces(places, {search = '', category = ''} = {}) {
  const phrase = fold(search), words = phrase.split(' ')
  /** @type {T[][]} */
  const ranked = [[], [], [], []]
  for (const place of places) {
    const own = placeCategory(place)
    if (category && own?.slug !== category) continue
    const names = Array.isArray(place.keywords) ? place.keywords : []
    const title = fold(place.title), fields = [title, fold(own?.title), fold(place.floor), ...names.map(fold)]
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
 * @param {string} value
 * @param {{server: string | URL, anchors: () => Anchor[] | Promise<Anchor[]>}} options
 * @returns {Promise<string>}
 */
export async function placeFromCode(value, {server, anchors}) {
  const {origin, protocol} = new URL(server)
  let address
  try { address = new URL(value) } catch { /* Not an address, so it is refused below. */ }
  if (address?.origin !== origin || address.protocol !== protocol || address.username || address.password)
    throw new RouteError('foreign_code','This code is not from this campus. Choose your start from the list.')
  const code = address.pathname.split('/').filter(Boolean).at(-1)?.toLowerCase()
  const match = (await anchors()).find(anchor => anchor.code.toLowerCase() === code)
  if (!match) throw new RouteError('unknown_code','This code is not in use. Choose your start from the list.')
  return match.place
}

/**
 * Connect to the versioned places, codes and route endpoints under one action URL.
 * @param {{base: string | URL, request?: Request, timeout?: number}} options `timeout` is in milliseconds.
 */
export function createServerEngine({base, request = fetch, timeout = 10000}) {
  const root = new URL(base)
  const loopback = root.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(root.hostname)
  if ((!loopback && root.protocol !== 'https:') || root.username || root.password || root.search || root.hash)
    throw new TypeError('Use an HTTPS action URL or local test server.')
  if (!root.pathname.endsWith('/')) root.pathname += '/'
  /** @type {Map<string, {until: number, directoryUrl: string | null}>} */
  const blocked = new Map()
  /** @param {string | null} [directoryUrl] */
  const tooMany = directoryUrl => new RouteError('rate_limited','Too many requests. Please wait before trying again.',directoryUrl)

  /**
   * @param {URL} url
   * @param {{signal?: AbortSignal | null}} [options]
   */
  async function load(url, {signal} = {}) {
    const key = url.pathname
    const block = blocked.get(key)
    if (block && block.until > Date.now())
      throw tooMany(block.directoryUrl)
    const controller = new AbortController()
    const stop = () => controller.abort()
    if (signal?.aborted) throw signal.reason
    signal?.addEventListener('abort', stop, {once:true})
    const timer = setTimeout(stop, timeout)
    let limited = false
    try {
      const response = await request(url, {
        signal:controller.signal, cache:'no-store', credentials:'omit', redirect:'error'
      })
      if (response.status === 429) {
        limited = true
        const seconds = Number(response.headers.get('Retry-After'))
        blocked.set(key, {until:Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds : 60)*1000, directoryUrl:null})
      }
      const body = await response.json()
      if (body?.version === 1 && body.status === 'failed' && text(body.reason) && text(body.message)) {
        const directoryUrl = webPage(body.directory_url,url), block = blocked.get(key)
        if (limited && block) block.directoryUrl = directoryUrl   // Shown again when asked too soon.
        throw new RouteError(body.reason,body.message,directoryUrl)
      }
      if (limited) throw Error()   // A proxy can send a 429 of its own, in any form.
      if (body?.version !== 1)
        throw new RouteError('version','This server uses an unsupported format. Check the campus settings.')
      if (!response.ok || body.status !== 'ok') throw Error()
      return body
    } catch (error) {
      if (signal?.aborted) throw signal.reason
      if (error instanceof RouteError) throw error
      if (limited) throw tooMany()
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
  /**
   * @param {AbortSignal} [signal]
   * @returns {Promise<Anchor[]>}
   */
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
    /**
     * @param {string} value
     * @param {AbortSignal} [signal]
     */
    placeFromCode:(value,signal) => placeFromCode(value,{server:root,anchors:()=>anchors(signal)}),
    /**
     * @param {AbortSignal} [signal]
     * @returns {Promise<Place[]>}
     */
    async places(signal) {
      const {places} = await load(new URL('places',root),{signal})
      if (!Array.isArray(places) || !places.every(p=>text(p?.id) && p.id === p.id.trim() && text(p.title)) ||
          new Set(places.map(p=>p.id)).size !== places.length)
        throw new RouteError('directory','The campus directory could not be read.')
      return places
    }
  }
}
