// A campus map drawn as inline SVG from plain data. It holds no campus names, map service or route planning.
// Positions are [longitude, latitude], as in GeoJSON. Drawing units are meters east and south of the campus origin.

/** @typedef {import('./index.js').Position} Position */
/** @typedef {import('./index.js').Route} Route */
/**
 * A point in drawing units.
 * @typedef {[number, number]} Point
 */
/** @typedef {(position: number[]) => Point} Projection */
/** @typedef {{x: number, y: number, w: number, h: number}} View */
/** @typedef {{width: number, height: number}} Size */
/** @typedef {{name: string | null, lines: Position[][], point: Position | null}} Closure */
/**
 * Positions are [longitude, latitude]. A label's `dx` and `dy` move it, in screen pixels. `below` puts a path's name under it.
 * @typedef {object} Campus
 * @property {number[]} origin
 * @property {{label?: string, kind: string, ring: number[][]}[]} areas
 * @property {Way[]} ways
 * @property {{label?: string, kind: string, at: number[], dx?: number, dy?: number}[]} places
 */
/** @typedef {{label?: string, kind: string, line: number[][], below?: boolean, dx?: number}} Way */
/** @typedef {[left: number, right: number, top: number, bottom: number]} Box */
/** @typedef {{anchor: string, x: number, y: number, box: Box}} Word */

const SVG = 'http://www.w3.org/2000/svg'
const SMALLEST = 40   // the narrowest view in meters
const LARGEST = 2000  // the widest
const CLOSE = 40    // how far a path's name can be from a route end and still name it
const NEAR = 200      // how close a route must come to a campus feature to be on that campus

/**
 * Turn positions into meters east and south of an origin.
 * @param {number[]} origin
 * @returns {Projection}
 */
export function projection([lng0, lat0]) {
  const east = 111320 * Math.cos(lat0 * Math.PI / 180)
  return ([lng, lat]) => [(lng - lng0) * east, (lat0 - lat) * 110574]
}

/**
 * The part of the route's line each step covers, from the step's `coordinate`
 * index to the next step's. A step without a usable index gets null.
 * @param {Route} route
 * @returns {(Position[] | null)[]}
 */
export function sections(route) {
  const line = route.geometry.coordinates
  /** @type {(step: import('./index.js').RouteStep) => number | null} */
  const index = step => {
    const at = step?.coordinate
    return at !== undefined && Number.isInteger(at) && at >= 0 && at < line.length ? at : null
  }
  return route.steps.map((step, i) => {
    const start = index(step)
    if (start === null) return null
    if (i === route.steps.length - 1) return [line[start]]
    const end = index(route.steps[i + 1])
    return end === null || end < start ? null : line.slice(start, end + 1)
  })
}

/** @type {(p: any) => p is Position} */
const isPosition = p => Array.isArray(p) && p.length >= 2 &&
  Number.isFinite(p[0]) && Math.abs(p[0]) <= 180 && Number.isFinite(p[1]) && Math.abs(p[1]) <= 90
/** @type {(line: any) => line is Position[]} */
const isLine = line => Array.isArray(line) && line.length > 1 && line.every(isPosition)

/**
 * The closed features the route goes around, from its optional `closures`, each as
 * {name, lines, point}: the lines of a walkway, or the point of a connector or entrance.
 * One that cannot be drawn is left out. The route's own notes still name it.
 * @param {Pick<Route, 'closures'>} route
 * @returns {Closure[]}
 */
export function closures(route) {
  if (!Array.isArray(route?.closures)) return []
  return route.closures.flatMap(/** @returns {Closure[]} */ closure => {
    const {type, coordinates} = closure?.geometry ?? {}
    const name = typeof closure?.name === 'string' && closure.name.trim() || null
    if (type === 'Point') return isPosition(coordinates) ? [{name, lines: [], point: coordinates}] : []
    const all = type === 'LineString' ? [coordinates] : type === 'MultiLineString' && Array.isArray(coordinates) ? coordinates : []
    const lines = all.filter(isLine)
    return lines.length ? [{name, lines, point: null}] : []
  })
}

// How far along the segment from a to b, as fractions, the view holds it. Null when it does not.
/**
 * @param {Point} a
 * @param {Point} b
 * @param {View} view
 * @returns {[number, number] | null}
 */
function within([x, y], b, view) {
  const dx = b[0] - x, dy = b[1] - y
  let low = 0, high = 1
  for (const [from, by, least, most] of [[x, dx, view.x, view.x + view.w], [y, dy, view.y, view.y + view.h]]) {
    if (by) {
      const [enter, leave] = [(least - from) / by, (most - from) / by].sort((p, q) => p - q)
      low = Math.max(low, enter)
      high = Math.min(high, leave)
    } else if (from < least || from > most) return null
  }
  return low <= high ? [low, high] : null
}

/**
 * Points spaced evenly along a line, only those inside the view, so a line far
 * longer than the view costs no more than the part of it on screen.
 * @param {Point[]} line
 * @param {number} every
 * @param {View} view
 * @returns {Point[]}
 */
export function spaced(line, every, view) {
  /** @type {Point[]} */
  const found = []
  let start = 0
  for (const [i, [x, y]] of line.slice(0, -1).entries()) {
    const dx = line[i + 1][0] - x, dy = line[i + 1][1] - y, length = Math.hypot(dx, dy)
    const seen = length ? within([x, y], line[i + 1], view) : null
    if (seen) {
      const [low, high] = seen
      // The first point is half a space in, and the spacing carries on around each bend.
      for (let n = Math.ceil((start + low * length) / every - 0.5); (n + 0.5) * every < start + high * length; n++) {
        const t = ((n + 0.5) * every - start) / length
        found.push([x + dx * t, y + dy * t])
      }
    }
    start += length
  }
  return found
}

/**
 * The view that holds every point, in the shape of the screen area.
 * @param {Point[]} points
 * @param {number} aspect
 * @param {number} [margin]
 * @returns {View}
 */
export function fitView(points, aspect, margin = 0.27) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let w = Math.max((right - left) * (1 + margin * 2), SMALLEST)
  let h = Math.max((bottom - top) * (1 + margin * 2), SMALLEST / aspect)
  if (w / h < aspect) w = h * aspect
  else h = w / aspect
  return {x: (left + right - w) / 2, y: (top + bottom - h) / 2, w, h}
}

/**
 * Zoom by a factor above 1 to close in, holding the point at fractions (fx, fy) of the view still.
 * @param {View} view
 * @param {number} factor
 * @param {number} [fx]
 * @param {number} [fy]
 * @param {number} [widest]
 * @returns {View}
 */
export function zoomView(view, factor, fx = 0.5, fy = 0.5, widest = LARGEST) {
  // A long route can fit wider than the usual limit, and zooming out from it must not zoom in.
  const w = Math.min(Math.max(view.w / factor, Math.min(SMALLEST, view.w)), Math.max(widest, view.w))
  const h = w * view.h / view.w
  return {x: view.x + (view.w - w) * fx, y: view.y + (view.h - h) * fy, w, h}
}

// Distance from a point to a line of one or more positions, in meters.
/**
 * @param {Point} point
 * @param {Point[]} line
 */
function gap([px, py], line) {
  return Math.min(...line.map(([ax, ay], i) => {
    const [bx, by] = line[i + 1] ?? line[i]
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(px - ax - t * dx, py - ay - t * dy)
  }))
}

const PARALLEL = Math.cos(10 * Math.PI / 180)

/**
 * The parts of the line that run along the way, each a line of its own. A segment of the line counts where
 * a segment of the way lies beside it heading the same way or the opposite one, so a path that only
 * branches off or crosses does not. The way is expected to be drawn from the same positions the line is
 * planned over: points scattered about a path turn its segments too far to count. A stretch shorter than
 * `within` meters, or than half of a shorter line or way, is only a touch. `project` turns positions into
 * meters.
 * @param {Position[]} line
 * @param {number[][]} way
 * @param {number} [within]
 * @param {Projection} [project]
 * @returns {Position[][]}
 */
export function walked(line, way, within = 1, project = point => /** @type {Point} */ (point)) {
  const route = line.map(project), side = way.map(project)
  /** @param {Point[]} points */
  const segments = points => points.slice(1).flatMap((to, i) => {
    const [x, y] = points[i], length = Math.hypot(to[0] - x, to[1] - y)
    return length ? [{i, x, y, length, ux: (to[0] - x) / length, uy: (to[1] - y) / length}] : []
  })
  const ways = segments(side)
  let total = 0
  const own = segments(route).map(segment => {
    const start = total
    total += segment.length
    return {...segment, start}
  })

  // The distances along the line, in meters from its start, that have the way beside them.
  /** @type {(axis: 0 | 1) => [number, number]} */
  const reach = axis => [Math.min(...side.map(p => p[axis])) - within, Math.max(...side.map(p => p[axis])) + within]
  const [left, right] = reach(0), [top, bottom] = reach(1)
  const nearby = own.filter(a => {
    const x = a.x + a.ux * a.length, y = a.y + a.uy * a.length
    return Math.max(a.x, x) >= left && Math.min(a.x, x) <= right && Math.max(a.y, y) >= top && Math.min(a.y, y) <= bottom
  })
  const covered = nearby.flatMap(a => ways.flatMap(b => {
    if (Math.abs(a.ux * b.ux + a.uy * b.uy) < PARALLEL) return []
    // Where the way's segment begins and ends, seen from this one.
    const ends = [0, b.length].map(t => (b.x + b.ux * t - a.x) * a.ux + (b.y + b.uy * t - a.y) * a.uy)
    let low = Math.max(0, Math.min(...ends)), high = Math.min(a.length, Math.max(...ends))
    // The distance to the side changes evenly along the segment, so the part near enough is one stretch.
    const off = (a.x - b.x) * b.uy - (a.y - b.y) * b.ux, turn = a.ux * b.uy - a.uy * b.ux
    if (Math.abs(turn) < 1e-9) {
      if (Math.abs(off) > within) return []
    } else {
      const [from, to] = [(-within - off) / turn, (within - off) / turn].sort((p, q) => p - q)
      low = Math.max(low, from)
      high = Math.min(high, to)
    }
    return high > low ? [[a.start + low, a.start + high]] : []
  })).sort((a, b) => a[0] - b[0])

  /** @type {[number, number][]} */
  const runs = []
  for (const [low, high] of covered) {
    const last = runs.at(-1)
    if (last && low <= last[1] + 0.05) last[1] = Math.max(last[1], high)
    else runs.push([low, high])
  }

  const least = Math.min(within, total / 2, ways.reduce((sum, b) => sum + b.length, 0) / 2)
  // The position at a distance along the line, in the line's own coordinates.
  /** @type {(s: number) => Position} */
  const position = s => {
    const a = own.find(segment => s <= segment.start + segment.length + 1e-9) ?? own[own.length - 1]
    const t = Math.max(0, Math.min(1, (s - a.start) / a.length))
    if (t < 1e-6) return line[a.i]
    if (t > 1 - 1e-6) return line[a.i + 1]
    /** @type {number[]} */
    const from = line[a.i]
    /** @type {number[]} */
    const to = line[a.i + 1]
    return /** @type {Position} */ (from.map((value, axis) => value + (to[axis] - value) * t))
  }
  return runs.filter(([from, to]) => to - from > least + 1e-6).map(([from, to]) => [
    position(from),
    ...own.filter(a => a.start > from + 1e-6 && a.start < to - 1e-6).map(a => line[a.i]),
    position(to)
  ])
}

// The middle of the longest of the lines, measured along it, and its length. Meters.
/**
 * @param {Point[][]} lines
 * @returns {Point}
 */
function halfway(lines) {
  /** @type {(line: Point[]) => number} */
  const span = line => line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - line[i][0], y - line[i][1]), 0)
  const line = lines.reduce((best, next) => span(next) > span(best) ? next : best)
  let left = span(line) / 2
  for (const [i, [x, y]] of line.slice(0, -1).entries()) {
    const dx = line[i + 1][0] - x, dy = line[i + 1][1] - y, length = Math.hypot(dx, dy)
    if (length && left <= length) return [x + dx * left / length, y + dy * left / length]
    left -= length
  }
  return line[0]
}

// Where the word "Closed" can go around its icon, in pixels from it: the text's anchor and the box it fills.
/** @type {Word[]} */
const WORDS = [
  {anchor: 'start', x: 13, y: 4, box: [12, 52, -7, 7]},
  {anchor: 'end', x: -13, y: 4, box: [-52, -12, -7, 7]},
  {anchor: 'middle', x: 0, y: 22, box: [-20, 20, 11, 25]},
  {anchor: 'middle', x: 0, y: -14, box: [-20, 20, -25, -11]}
]

// Where a closure's sign goes and which way its word is: the first place that is on screen, clear of the
// markers at the route's ends and off the route, or the best there is. `places` are in order of preference.
/**
 * @param {Point[]} places
 * @param {View} view
 * @param {number} px
 * @param {Point[]} walking
 */
function placeSign(places, view, px, walking) {
  const ends = walking.length ? [walking[0], walking[walking.length - 1]] : []
  // Whether a box around the place, in pixels from it, is in view and clear of both markers.
  /** @type {(at: Point, box: Box) => boolean} */
  const fits = ([x, y], [left, right, top, bottom]) => {
    const [l, r, t, b] = [x + left * px, x + right * px, y + top * px, y + bottom * px]
    return l >= view.x && r <= view.x + view.w && t >= view.y && b <= view.y + view.h &&
      !ends.some(([ex, ey]) => l < ex + 10 * px && r > ex - 10 * px && t < ey + 10 * px && b > ey - 10 * px)
  }
  /** @type {(at: Point, box: Box) => boolean} */
  const onRoute = ([x, y], [left, right, top, bottom]) => {
    const box = {x: x + left * px, y: y + top * px, w: (right - left) * px, h: (bottom - top) * px}
    return walking.some((a, i) => walking[i + 1] && within(a, walking[i + 1], box))
  }
  /** @type {{at: Point, word: Word} | null} */
  let best = null
  let least = Infinity
  for (const at of places) {
    const icon = (fits(at, [-10, 10, -10, 10]) ? 0 : 4) + (walking.length && gap(at, walking) < 12 * px ? 1 : 0)
    for (const word of WORDS) {
      const cost = icon + (fits(at, word.box) ? 0 : 2) + (onRoute(at, word.box) ? 1 : 0)
      if (cost < least) [best, least] = [{at, word}, cost]
      if (!cost) return best
    }
  }
  return best
}

// Whether two segments cross each other, which no distance from their ends shows.
/**
 * @param {Point} a
 * @param {Point} b
 * @param {Point} c
 * @param {Point} d
 */
function cross(a, b, c, d) {
  /** @type {(p: Point, q: Point, r: Point) => number} */
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/**
 * Whether the line and any of the shapes pass within a distance of each other. Meters.
 * @param {Point[]} line
 * @param {Point[][]} shapes
 * @param {number} [within]
 */
export function comesNear(line, shapes, within = NEAR) {
  return shapes.some(shape => line.some(point => gap(point, shape) < within) || shape.some(point => gap(point, line) < within) ||
    line.slice(1).some((end, i) => shape.slice(1).some((to, j) => cross(line[i], end, shape[j], to))))
}

/**
 * Give the view a new screen size, keeping its center and scale.
 * @param {View} view
 * @param {Size} from
 * @param {Size} to
 * @returns {View}
 */
export function resizeView(view, from, to) {
  const scale = view.w / from.width
  const w = scale * to.width, h = scale * to.height
  return {x: view.x + (view.w - w) / 2, y: view.y + (view.h - h) / 2, w, h}
}

/**
 * Move the view by fractions of its own size.
 * @type {(view: View, dx: number, dy: number) => View}
 */
export const panView = (view, dx, dy) => ({...view, x: view.x + view.w * dx, y: view.y + view.h * dy})

// What each class looks like until a page's CSS says otherwise, which any rule does: these are written as
// attributes, not styles. Where an element has two of the classes, the later one here wins.
const COLORS = Object.entries(/** @type {Record<string, Record<string, string>>} */ ({
  'map-area': {fill: '#dcd8c8'},
  'map-building': {fill: '#cdbf9f'},
  'map-garden': {fill: '#b9dba4'},
  'map-way': {stroke: '#ffffff'},
  'map-stairs': {stroke: '#6d6353'},
  'map-ramp': {stroke: '#36685a'},
  'map-over': {stroke: '#ffffff'},
  'map-closed': {stroke: '#ffffff'},
  'map-closed-crosses': {stroke: '#a3141b'},
  'map-closed-icon': {fill: '#a3141b', stroke: '#ffffff'},
  'map-closed-bar': {stroke: '#ffffff'},
  'map-fountain': {fill: '#8cc7e6', stroke: '#1f6d96'},
  'map-casing': {stroke: '#ffffff'},
  'map-route': {stroke: '#124c41'},
  'map-current': {stroke: '#b2591c'},
  'map-current-dash': {stroke: '#ffffff'},
  'map-current-point': {fill: 'none', stroke: '#b2591c'},
  'map-start': {fill: '#124c41', stroke: '#ffffff'},
  'map-end': {fill: '#8a3d0c', stroke: '#ffffff'},
  'map-label': {fill: '#153e36', stroke: '#f7f7ef', 'paint-order': 'stroke', 'font-weight': '650'},
  'map-way-label': {'font-weight': '450'},
  'map-closed-label': {fill: '#a3141b', 'font-weight': '800'},
  'map-letter': {fill: '#ffffff', 'font-weight': '800'},
  'map-entrance': {fill: '#8a3d0c', 'font-weight': '800'},
}))

/**
 * Draw the campus and a route on it.
 * @param {SVGSVGElement} svg An svg element with a size and a background set by CSS.
 * @param {Campus} campus
 */
export function createMap(svg, campus) {
  const project = projection(campus.origin)
  /** @type {Route | null} */
  let route = null
  /** @type {(Position[] | null)[]} */
  let parts = []
  /** @type {number | null} */
  let current = null
  /** @type {View | null} */
  let view = null
  /** @type {Size | null} */
  let drawn = null
  /**
   * Where the route runs along stairs and ramps, found once for each route.
   * @type {Way[]}
   */
  let over = []
  /**
   * The closures the route goes around, in drawing units.
   * @type {{name: string | null, lines: Point[][], at: Point}[]}
   */
  let closed = []
  /**
   * What the view was fitted to, until the visitor moves it.
   * @type {Point[] | null}
   */
  let framed = null
  const size = () => ({width: svg.clientWidth || 320, height: svg.clientHeight || 300})
  const shapes = () => [
    ...campus.areas.map(a => [...a.ring, a.ring[0]]), ...campus.ways.map(w => w.line), ...campus.places.map(p => [p.at])
  ].map(shape => shape.map(project))

  /** @param {Point[]} positions */
  function fit(positions) {
    const {width, height} = size()
    framed = positions
    view = fitView(positions, width / height)
    drawn = {width, height}
    draw()
  }

  // How far out the visitor can zoom: never less than the whole route on this screen.
  function widest() {
    const {width, height} = size()
    return route ? Math.max(LARGEST, fitView(route.geometry.coordinates.map(project), width / height).w) : LARGEST
  }

  /**
   * @param {string} name
   * @param {{class: string, [attribute: string]: string | number}} attributes
   * @param {string} [text]
   */
  function node(name, attributes, text) {
    const element = document.createElementNS(SVG, name), classes = attributes.class.split(' ')
    for (const [name, colors] of COLORS) if (classes.includes(name)) attributes = {...attributes, ...colors}
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, /** @type {string} */ (value))
    if (text !== undefined) element.textContent = text
    svg.append(element)
    return element
  }

  // A route far from the campus belongs to another one, so this campus is not drawn under it.
  function onCampus() {
    const known = shapes()
    return !route || !known.length || comesNear(route.geometry.coordinates.map(project), known)
  }

  function draw() {
    if (!view) return
    const now = size()
    // A view the visitor has not moved is fitted again, so turning the screen crops nothing.
    if (drawn && (drawn.width !== now.width || drawn.height !== now.height))
      view = framed ? fitView(framed, now.width / now.height) : resizeView(view, drawn, now)
    drawn = now
    const px = view.w / now.width   // meters per screen pixel, so lines and text keep their size
    const local = onCampus() ? campus : {areas: [], ways: [], places: []}
    svg.setAttribute('viewBox', [view.x, view.y, view.w, view.h].join(' '))
    svg.replaceChildren()
    /** @type {(line: number[][]) => string} */
    const points = line => line.map(p => project(p).join(',')).join(' ')
    /** @type {(line: number[][], cls: string, width: number, extra?: Record<string, string | number>) => SVGElement} */
    const stroke = (line, cls, width, extra = {}) => node('polyline', {
      class: cls, points: points(line), fill: 'none', 'stroke-width': width * px,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra
    })
    /** @type {(at: number[], text: string, cls: string, dy?: number, dx?: number) => void} */
    const label = (at, text, cls, dy = 0, dx = 0) => {
      const [x, y] = project(at)
      node('text', {
        class: cls, x: x + dx * px, y: y + dy * px, 'font-size': 11 * px,
        'stroke-width': 3 * px, 'text-anchor': 'middle'
      }, text)
    }
    /** @type {(positions: number[][]) => Position} */
    const middle = positions => {
      const mean = (/** @type {0 | 1} */ i) => positions.reduce((sum, p) => sum + p[i], 0) / positions.length
      return [mean(0), mean(1)]
    }

    // Stairs carry cross bars and ramps dots, so neither is told apart by color alone.
    /** @type {(way: Way, cls: string, width: number) => void} */
    const mark = (way, cls, width) => {
      if (way.kind === 'stairs') stroke(way.line, 'map-stairs' + cls, width, {'stroke-dasharray': [2 * px, 4 * px].join(' '), 'stroke-linecap': 'butt'})
      if (way.kind === 'ramp') stroke(way.line, 'map-ramp' + cls, 3, {'stroke-dasharray': [0, 7 * px].join(' ')})
    }
    for (const area of local.areas) node('polygon', {class: 'map-area map-' + area.kind, points: points(area.ring)})
    for (const way of local.ways) {
      stroke(way.line, 'map-way', 9)
      mark(way, '', 9)
    }
    // Under the route, which a closed path can meet, cross, or share a line with on another floor.
    for (const {lines} of closed) for (const line of lines) node('polyline', {
      class: 'map-closed', points: line.map(p => p.join(',')).join(' '), fill: 'none', 'stroke-width': 11 * px,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round'
    })

    if (route) {
      const line = route.geometry.coordinates
      stroke(line, 'map-casing', 11)
      stroke(line, 'map-route', 6, {'data-points': line.length})
      const part = current === null ? null : parts[current]
      if (part) {
        if (part.length > 1) {
          stroke(part, 'map-current', 10, {'data-points': part.length})
          stroke(part, 'map-current-dash', 3, {'stroke-dasharray': [6 * px, 7 * px].join(' ')})
        } else {
          const [x, y] = project(part[0])
          node('circle', {class: 'map-current-point', cx: x, cy: y, r: 16 * px, 'stroke-width': 4 * px, 'data-points': 1})
        }
      }
    }

    // Drawn again over the route, which would otherwise hide them on the very paths being walked.
    if (route && local === campus) for (const way of over) mark(way, ' map-over', 13)
    for (const place of local.places) {
      const [x, y] = project(place.at)
      if (place.kind === 'fountain') node('circle', {class: 'map-fountain', cx: x, cy: y, r: 6 * px, 'stroke-width': 2 * px})
    }

    // A closure comes with the route, so it is drawn even where the campus is not. Crosses, an icon and
    // a word mark it, so it is told apart from stairs and ramps without color.
    const walking = route ? route.geometry.coordinates.map(project) : []
    /** @type {{at: Point, word: Word}[]} */
    const signs = []
    const shown = view
    for (const {lines, at} of closed) {
      const [mx, my] = at, off = (/** @type {Point} */ [x, y]) => Math.hypot(x - mx, y - my)
      // None on the way being walked.
      const spots = lines.map(line => spaced(line, 15 * px, shown).filter(spot => gap(spot, walking) > 5 * px))
      /** @type {Point[]} */
      const places = lines.length ? [at, ...spots.flat().sort((p, q) => off(p) - off(q))] :
        [[0, 0], [22, 0], [-22, 0], [0, 22], [0, -22]].map(([dx, dy]) => /** @type {Point} */ ([mx + dx * px, my + dy * px]))
      const sign = placeSign(places, view, px, walking)
      if (!sign) continue   // only for a list with no places, and there is always one
      const [x, y] = sign.at
      signs.push(sign)
      const arm = 4 * px
      // Nor behind the icon and the word, which would be hard to read over them.
      const clear = (/** @type {Point} */ [cx, cy]) => [[-10, 10, -10, 10], sign.word.box].every(([left, right, top, bottom]) =>
        cx + arm <= x + left * px || cx - arm >= x + right * px || cy + arm <= y + top * px || cy - arm >= y + bottom * px)
      for (const spot of spots) {
        const crosses = spot.filter(clear).map(([cx, cy]) =>
          `M${cx - arm} ${cy - arm}L${cx + arm} ${cy + arm}M${cx - arm} ${cy + arm}L${cx + arm} ${cy - arm}`).join('')
        if (crosses) node('path', {class: 'map-closed-crosses', d: crosses, fill: 'none', 'stroke-width': 2 * px})
      }
      node('circle', {class: 'map-closed-icon', cx: x, cy: y, r: 9 * px, 'stroke-width': 2 * px})
      node('path', {class: 'map-closed-bar', d: `M${x - 5 * px} ${y}L${x + 5 * px} ${y}`, 'stroke-width': 3 * px})
    }

    for (const area of local.areas) if (area.label) label(middle(area.ring), area.label, 'map-label')
    for (const way of local.ways) if (way.label) label(middle(way.line), way.label, 'map-label map-way-label', way.below ? 17 : -8, way.dx ?? 0)
    for (const place of local.places) if (place.label) label(place.at, place.label, 'map-label', place.dy ?? -11, place.dx ?? 0)
    // Beside the icon, clear of a path's own name above or below it.
    for (const {at: [x, y], word} of signs) node('text', {
      class: 'map-label map-closed-label', x: x + word.x * px, y: y + word.y * px, 'font-size': 11 * px, 'stroke-width': 3 * px,
      'text-anchor': word.anchor
    }, 'Closed')

    if (route) {
      const line = route.geometry.coordinates, start = line[0], finish = line[line.length - 1]
      const [sx, sy] = project(start), [ex, ey] = project(finish)
      node('circle', {class: 'map-start', cx: sx, cy: sy, r: 9 * px, 'stroke-width': 2 * px})
      label(start, 'A', 'map-letter', 4)
      node('rect', {class: 'map-end', x: ex - 9 * px, y: ey - 9 * px, width: 18 * px, height: 18 * px, 'stroke-width': 2 * px})
      label(finish, 'B', 'map-letter', 4)
      // An end with no named entrance already has its place label, unless this campus is not drawn.
      const labeled = new Set([...local.areas, ...local.places].map(feature => feature.label))
      // A path is named at its middle, which counts only when that is close to the end in question.
      /** @type {(a: Position, b: Position) => boolean} */
      const close = (a, b) => { const [ax, ay] = project(a), [bx, by] = project(b); return Math.hypot(ax - bx, ay - by) < CLOSE }
      /** @type {(end: Route['from'], at: Position) => boolean} */
      const named = (end, at) => labeled.has(end.title) || local.ways.some(way => way.label === end.title && close(middle(way.line), at))
      /** @type {(end: Route['from'], at: Position) => string} */
      const name = (end, at) => end.entrance || (named(end, at) ? '' : end.title)
      const from = name(route.from, start), to = name(route.to, finish)
      if (from) label(start, from, 'map-label map-entrance map-from', 38)
      if (to) label(finish, to, 'map-label map-entrance map-to', 25)
    }
  }

  function describe() {
    if (!route) return svg.setAttribute('aria-label', 'Campus map')
    const step = current === null ? '' :
      parts[current] ? ', step ' + (current + 1) + ' highlighted' : ', step ' + (current + 1) + ' cannot be shown on the map'
    const names = [...new Set(closed.map(({name, lines}) => name ?? (lines.length ? 'a path with no name' : 'a point with no name')))]
    const shut = names.length ? '. Closed: ' + names.join(', ') : ''
    svg.setAttribute('aria-label', 'Campus map of the walk from ' + route.from.title + ' to ' + route.to.title + step + shut)
  }

  // Drag with one finger or the mouse, pinch with two.
  /** @type {Map<number, {x: number, y: number}>} */
  const pointers = new Map()
  const spread = () => {
    const [a, b] = [...pointers.values()]
    return {distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}
  }
  svg.addEventListener('pointerdown', event => {
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY})
    svg.setPointerCapture?.(event.pointerId)
  })
  svg.addEventListener('pointermove', event => {
    const last = pointers.get(event.pointerId)
    if (!last || !view) return
    const before = pointers.size === 2 ? spread() : null
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY})
    const {width, height} = size()
    if (before) {
      const after = spread(), box = svg.getBoundingClientRect()
      framed = null
      view = panView(view, (before.x - after.x) / width, (before.y - after.y) / height)
      if (before.distance && after.distance)
        view = zoomView(view, after.distance / before.distance, (after.x - box.left) / width, (after.y - box.top) / height, widest())
    } else if (pointers.size === 1) {
      framed = null
      view = panView(view, (last.x - event.clientX) / width, (last.y - event.clientY) / height)
    }
    draw()
  })
  for (const name of /** @type {const} */ (['pointerup', 'pointercancel'])) svg.addEventListener(name, event => pointers.delete(event.pointerId))

  if (typeof ResizeObserver === 'function') new ResizeObserver(() => draw()).observe(svg)

  return {
    /** @param {Route} next */
    show(next) {
      route = next
      parts = sections(next)
      current = null
      over = campus.ways.filter(way => way.kind === 'stairs' || way.kind === 'ramp').flatMap(way =>
        walked(next.geometry.coordinates, way.line, 1, project).map(line => ({kind: way.kind, line})))
      closed = closures(next).map(({name, lines, point}) => {
        const drawn = lines.map(line => line.map(project))
        return {name, lines: drawn, at: point ? project(point) : halfway(drawn)}
      })
      describe()
      fit(next.geometry.coordinates.map(project))
    },
    clear() {
      route = current = view = drawn = framed = null
      parts = []
      over = []
      closed = []
      pointers.clear()
      svg.replaceChildren()
      describe()
    },
    /** @param {number | null} index */
    highlight(index) {
      current = index
      describe()
      draw()
    },
    fitRoute() { fit(route ? route.geometry.coordinates.map(project) : shapes().flat()) },
    fitStep() {
      const part = current === null ? null : parts[current]
      if (part) fit(part.map(project))
    },
    canFitStep: () => current !== null && Boolean(parts[current]),
    /** @param {number} factor */
    zoom(factor) {
      if (!view) return
      const next = zoomView(view, factor, 0.5, 0.5, widest())
      // A zoom already at its limit moves nothing, so the view still counts as fitted.
      if (Math.abs(next.w - view.w) > 1e-6) { framed = null; view = next; draw() }
    },
    /**
     * @param {number} dx
     * @param {number} dy
     */
    pan(dx, dy) { if (view) { framed = null; view = panView(view, dx, dy); draw() } }
  }
}
