// A campus map drawn as inline SVG from plain data. It holds no campus names, map service or route planning.
// Positions are [longitude, latitude], as in GeoJSON. Drawing units are meters east and south of the campus origin.

const SVG = 'http://www.w3.org/2000/svg'
const SMALLEST = 40   // the narrowest view in meters
const LARGEST = 2000  // the widest
const CLOSE = 40    // how far a path's name can be from a route end and still name it
const NEAR = 200      // how close a route must come to a campus feature to be on that campus

export function projection([lng0, lat0]) {
  const east = 111320 * Math.cos(lat0 * Math.PI / 180)
  return ([lng, lat]) => [(lng - lng0) * east, (lat0 - lat) * 110574]
}

/**
 * The part of the route's line each step covers, from the step's `coordinate`
 * index to the next step's. A step without a usable index gets null.
 */
export function sections(route) {
  const line = route.geometry.coordinates
  const index = step => Number.isInteger(step?.coordinate) && step.coordinate >= 0 && step.coordinate < line.length
    ? step.coordinate : null
  return route.steps.map((step, i) => {
    const start = index(step)
    if (start === null) return null
    if (i === route.steps.length - 1) return [line[start]]
    const end = index(route.steps[i + 1])
    return end === null || end < start ? null : line.slice(start, end + 1)
  })
}

/** The view that holds every point, in the shape of the screen area. */
export function fitView(points, aspect, margin = 0.27) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let w = Math.max((right - left) * (1 + margin * 2), SMALLEST)
  let h = Math.max((bottom - top) * (1 + margin * 2), SMALLEST / aspect)
  if (w / h < aspect) w = h * aspect
  else h = w / aspect
  return {x: (left + right - w) / 2, y: (top + bottom - h) / 2, w, h}
}

/** Zoom by a factor above 1 to close in, holding the point at fractions (fx, fy) of the view still. */
export function zoomView(view, factor, fx = 0.5, fy = 0.5, widest = LARGEST) {
  // A long route can fit wider than the usual limit, and zooming out from it must not zoom in.
  const w = Math.min(Math.max(view.w / factor, Math.min(SMALLEST, view.w)), Math.max(widest, view.w))
  const h = w * view.h / view.w
  return {x: view.x + (view.w - w) * fx, y: view.y + (view.h - h) * fy, w, h}
}

// Distance from a point to a line of one or more positions, in meters.
function gap([px, py], line) {
  return Math.min(...line.map(([ax, ay], i) => {
    const [bx, by] = line[i + 1] ?? line[i]
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(px - ax - t * dx, py - ay - t * dy)
  }))
}

const STEP = 0.25   // meters between the points of a route that are compared with a way
const WINDOW = 1.5  // how far along a path its direction is read, so finely drawn points do not decide it
const PARALLEL = Math.cos(10 * Math.PI / 180)

// A path in meters that can be read by the distance along it.
function measured(points) {
  const at = [0]
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  const length = at.at(-1)
  // The segment holding a distance, and the fraction of the way along it.
  const find = s => {
    let low = 0, high = at.length - 2
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (at[mid] <= s) low = mid
      else high = mid - 1
    }
    return [low, Math.max(0, Math.min(1, (s - at[low]) / (at[low + 1] - at[low] || 1)))]
  }
  const point = (list, s) => {
    const [i, t] = find(s)
    return list[i].map((value, axis) => value + (list[i + 1][axis] - value) * t)
  }
  // The directions the path takes just before and just after a distance along it.
  const directions = s => [[s - WINDOW * 2, s], [s, s + WINDOW * 2]].flatMap(([from, to]) => {
    const [ax, ay] = point(points, Math.max(0, from)), [bx, by] = point(points, Math.min(length, to))
    const size = Math.hypot(bx - ax, by - ay)
    return size > 1e-6 ? [[(bx - ax) / size, (by - ay) / size]] : []
  })
  return {at, length, find, point, directions}
}

/**
 * The parts of the line that run along the way, each a line of its own. A point of the line counts where
 * the way passes beside it heading the same way or the opposite one, so a path that only branches off or
 * crosses does not, however finely either is drawn. A stretch shorter than `within` meters, or than half
 * of a shorter line, is only a touch. `project` turns positions into meters.
 */
export function walked(line, way, within = 1, project = point => point) {
  if (line.length < 2 || way.length < 2) return []
  const flat = way.map(project), meters = line.map(project), route = measured(meters), side = measured(flat)
  if (!route.length || !side.length) return []
  const xs = flat.map(p => p[0]), ys = flat.map(p => p[1])
  const box = [Math.min(...xs) - within, Math.min(...ys) - within, Math.max(...xs) + within, Math.max(...ys) + within]

  function beside(s) {
    const [x, y] = route.point(meters, s)
    if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) return false
    let headings
    return flat.slice(1).some((to, i) => {
      const from = flat[i], dx = to[0] - from[0], dy = to[1] - from[1], size = Math.hypot(dx, dy)
      if (!size) return false
      const t = ((x - from[0]) * dx + (y - from[1]) * dy) / (size * size)
      // Past either end of the way is not beside it.
      if ((i === 0 && t * size < -0.001) || (i === flat.length - 2 && (t - 1) * size > 0.001)) return false
      const near = Math.max(0, Math.min(1, t))
      if (Math.hypot(x - from[0] - near * dx, y - from[1] - near * dy) > within) return false
      // The segment being walked must not turn away from this one, as it does just past a corner.
      const [k] = route.find(s), ex = meters[k + 1][0] - meters[k][0], ey = meters[k + 1][1] - meters[k][1]
      if (Math.abs(ex * dx + ey * dy) < Math.hypot(ex, ey) * size * Math.SQRT1_2) return false
      headings ??= route.directions(s)
      return side.directions(side.at[i] + near * size)
        .some(([u, v]) => headings.some(([p, q]) => Math.abs(u * p + v * q) >= PARALLEL))
    })
  }

  // Where between a point that counts and one that does not the change falls.
  const edge = (inside, outside) => {
    for (let i = 0; i < 12; i++) {
      const mid = (inside + outside) / 2
      if (beside(mid)) inside = mid
      else outside = mid
    }
    return Math.round(inside * 100) / 100
  }
  const steps = Math.ceil(route.length / STEP)
  const stops = [...new Set([...route.at, ...Array.from({length: steps + 1}, (_, i) => route.length * i / steps)])].sort((a, b) => a - b)
  const runs = []
  let start = null, last = 0
  for (const s of stops) {
    if (beside(s)) start ??= s === 0 ? 0 : edge(s, last)
    else if (start !== null) {
      runs.push([start, edge(last, s)])
      start = null
    }
    last = s
  }
  if (start !== null) runs.push([start, route.length])

  const least = Math.min(within, route.length / 2)
  // The position at a distance along the line, in the line's own coordinates.
  const position = s => {
    const i = route.at.findIndex(d => Math.abs(d - s) < 0.02)
    return i < 0 ? route.point(line, s) : line[i]
  }
  return runs.filter(([from, to]) => to - from > least + 0.01).map(([from, to]) => [
    position(from), ...line.filter((_, i) => route.at[i] > from + 0.02 && route.at[i] < to - 0.02), position(to)
  ])
}

// Whether two segments cross each other, which no distance from their ends shows.
function cross(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/** Whether the line and any of the shapes pass within a distance of each other. Meters. */
export function comesNear(line, shapes, within = NEAR) {
  return shapes.some(shape => line.some(point => gap(point, shape) < within) || shape.some(point => gap(point, line) < within) ||
    line.slice(1).some((end, i) => shape.slice(1).some((to, j) => cross(line[i], end, shape[j], to))))
}

/** Give the view a new screen size, keeping its center and scale. */
export function resizeView(view, from, to) {
  const scale = view.w / from.width
  const w = scale * to.width, h = scale * to.height
  return {x: view.x + (view.w - w) / 2, y: view.y + (view.h - h) / 2, w, h}
}

/** Move the view by fractions of its own size. */
export const panView = (view, dx, dy) => ({...view, x: view.x + view.w * dx, y: view.y + view.h * dy})

/**
 * @param svg an svg element with a size set by CSS
 * @param campus {origin, areas: [{label, kind, ring}], ways: [{label, kind, line}], places: [{label, kind, at}]}
 */
export function createMap(svg, campus) {
  const project = projection(campus.origin)
  let route = null, parts = [], current = null, view = null, drawn = null
  let over = []               // where the route runs along stairs and ramps, found once for each route
  let framed = null           // what the view was fitted to, until the visitor moves it
  const size = () => ({width: svg.clientWidth || 320, height: svg.clientHeight || 300})
  const shapes = () => [
    ...campus.areas.map(a => [...a.ring, a.ring[0]]), ...campus.ways.map(w => w.line), ...campus.places.map(p => [p.at])
  ].map(shape => shape.map(project))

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

  function node(name, attributes, text) {
    const element = document.createElementNS(SVG, name)
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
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
    const points = line => line.map(p => project(p).join(',')).join(' ')
    const stroke = (line, cls, width, extra = {}) => node('polyline', {
      class: cls, points: points(line), fill: 'none', 'stroke-width': width * px,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra
    })
    const label = (at, text, cls, dy = 0, dx = 0) => {
      const [x, y] = project(at)
      node('text', {
        class: cls, x: x + dx * px, y: y + dy * px, 'font-size': 11 * px,
        'stroke-width': 3 * px, 'text-anchor': 'middle'
      }, text)
    }
    const middle = positions => [0, 1].map(i => positions.reduce((sum, p) => sum + p[i], 0) / positions.length)

    // Stairs carry cross bars and ramps dots, so neither is told apart by color alone.
    const mark = (way, cls, width) => {
      if (way.kind === 'stairs') stroke(way.line, 'map-stairs' + cls, width, {'stroke-dasharray': [2 * px, 4 * px].join(' '), 'stroke-linecap': 'butt'})
      if (way.kind === 'ramp') stroke(way.line, 'map-ramp' + cls, 3, {'stroke-dasharray': [0, 7 * px].join(' ')})
    }
    for (const area of local.areas) node('polygon', {class: 'map-area map-' + area.kind, points: points(area.ring)})
    for (const way of local.ways) {
      stroke(way.line, 'map-way', 9)
      mark(way, '', 9)
    }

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

    for (const area of local.areas) if (area.label) label(middle(area.ring), area.label, 'map-label')
    for (const way of local.ways) if (way.label) label(middle(way.line), way.label, 'map-label map-way-label', way.below ? 17 : -8, way.dx ?? 0)
    for (const place of local.places) if (place.label) label(place.at, place.label, 'map-label', place.dy ?? -11, place.dx ?? 0)

    if (route) {
      const line = route.geometry.coordinates
      const [sx, sy] = project(line[0]), [ex, ey] = project(line.at(-1))
      node('circle', {class: 'map-start', cx: sx, cy: sy, r: 9 * px, 'stroke-width': 2 * px})
      label(line[0], 'A', 'map-letter', 4)
      node('rect', {class: 'map-end', x: ex - 9 * px, y: ey - 9 * px, width: 18 * px, height: 18 * px, 'stroke-width': 2 * px})
      label(line.at(-1), 'B', 'map-letter', 4)
      // An end with no named entrance already has its place label, unless this campus is not drawn.
      const labeled = new Set([...local.areas, ...local.places].map(feature => feature.label))
      // A path is named at its middle, which counts only when that is close to the end in question.
      const close = (a, b) => { const [ax, ay] = project(a), [bx, by] = project(b); return Math.hypot(ax - bx, ay - by) < CLOSE }
      const named = (end, at) => labeled.has(end.title) || local.ways.some(way => way.label === end.title && close(middle(way.line), at))
      const name = (end, at) => end.entrance || (named(end, at) ? '' : end.title)
      const from = name(route.from, line[0]), to = name(route.to, line.at(-1))
      if (from) label(line[0], from, 'map-label map-entrance map-from', 38)
      if (to) label(line.at(-1), to, 'map-label map-entrance map-to', 25)
    }
  }

  function describe() {
    if (!route) return svg.setAttribute('aria-label', 'Campus map')
    const step = current === null ? '' :
      parts[current] ? ', step ' + (current + 1) + ' highlighted' : ', step ' + (current + 1) + ' cannot be shown on the map'
    svg.setAttribute('aria-label', 'Campus map of the walk from ' + route.from.title + ' to ' + route.to.title + step)
  }

  // Drag with one finger or the mouse, pinch with two.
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
  for (const name of ['pointerup', 'pointercancel']) svg.addEventListener(name, event => pointers.delete(event.pointerId))

  if (typeof ResizeObserver === 'function') new ResizeObserver(() => draw()).observe(svg)

  return {
    show(next) {
      route = next
      parts = sections(next)
      current = null
      over = campus.ways.filter(way => way.kind === 'stairs' || way.kind === 'ramp').flatMap(way =>
        walked(next.geometry.coordinates, way.line, 1, project).map(line => ({kind: way.kind, line})))
      describe()
      fit(next.geometry.coordinates.map(project))
    },
    clear() {
      route = current = view = drawn = framed = null
      parts = []
      over = []
      pointers.clear()
      svg.replaceChildren()
      describe()
    },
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
    zoom(factor) {
      const next = view && zoomView(view, factor, 0.5, 0.5, widest())
      // A zoom already at its limit moves nothing, so the view still counts as fitted.
      if (next && Math.abs(next.w - view.w) > 1e-6) { framed = null; view = next; draw() }
    },
    pan(dx, dy) { if (view) { framed = null; view = panView(view, dx, dy); draw() } }
  }
}
