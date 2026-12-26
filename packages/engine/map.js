// A campus map drawn as inline SVG from plain data. It holds no campus names, map service or route planning.
// Positions are [longitude, latitude], as in GeoJSON. Drawing units are meters east and south of the campus origin.

const SVG = 'http://www.w3.org/2000/svg'
const SMALLEST = 40   // the narrowest view in meters
const LARGEST = 2000  // the widest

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
export function zoomView(view, factor, fx = 0.5, fy = 0.5) {
  const w = Math.min(Math.max(view.w / factor, SMALLEST), LARGEST)
  const h = w * view.h / view.w
  return {x: view.x + (view.w - w) * fx, y: view.y + (view.h - h) * fy, w, h}
}

/** Move the view by fractions of its own size. */
export const panView = (view, dx, dy) => ({...view, x: view.x + view.w * dx, y: view.y + view.h * dy})

/**
 * @param svg an svg element with a size set by CSS
 * @param campus {origin, areas: [{label, kind, ring}], ways: [{label, kind, line}], places: [{label, kind, at}]}
 */
export function createMap(svg, campus) {
  const project = projection(campus.origin)
  let route = null, parts = [], current = null, view = null
  const size = () => ({width: svg.clientWidth || 320, height: svg.clientHeight || 300})
  const campusPoints = () => [
    ...campus.areas.flatMap(a => a.ring), ...campus.ways.flatMap(w => w.line), ...campus.places.map(p => p.at)
  ].map(project)

  function fit(positions) {
    const {width, height} = size()
    view = fitView(positions, width / height)
    draw()
  }

  function node(name, attributes, text) {
    const element = document.createElementNS(SVG, name)
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
    if (text !== undefined) element.textContent = text
    svg.append(element)
    return element
  }

  function draw() {
    if (!view) return
    const px = view.w / size().width   // meters per screen pixel, so lines and text keep their size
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

    for (const area of campus.areas) node('polygon', {class: 'map-area map-' + area.kind, points: points(area.ring)})
    for (const way of campus.ways) {
      stroke(way.line, 'map-way', 9)
      // Stairs carry cross bars and ramps dots, so neither is told apart by color alone.
      if (way.kind === 'stairs') stroke(way.line, 'map-stairs', 9, {'stroke-dasharray': [2 * px, 4 * px].join(' '), 'stroke-linecap': 'butt'})
      if (way.kind === 'ramp') stroke(way.line, 'map-ramp', 3, {'stroke-dasharray': [0, 7 * px].join(' ')})
    }
    for (const place of campus.places) {
      const [x, y] = project(place.at)
      if (place.kind === 'fountain') node('circle', {class: 'map-fountain', cx: x, cy: y, r: 6 * px, 'stroke-width': 2 * px})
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

    for (const area of campus.areas) if (area.label) label(middle(area.ring), area.label, 'map-label')
    for (const way of campus.ways) if (way.label) label(middle(way.line), way.label, 'map-label map-way-label', way.below ? 17 : -8)
    for (const place of campus.places) if (place.label) label(place.at, place.label, 'map-label', place.dy ?? -11, place.dx ?? 0)

    if (route) {
      const line = route.geometry.coordinates
      const [sx, sy] = project(line[0]), [ex, ey] = project(line.at(-1))
      node('circle', {class: 'map-start', cx: sx, cy: sy, r: 9 * px, 'stroke-width': 2 * px})
      label(line[0], 'A', 'map-letter', 4)
      node('rect', {class: 'map-end', x: ex - 9 * px, y: ey - 9 * px, width: 18 * px, height: 18 * px, 'stroke-width': 2 * px})
      label(line.at(-1), 'B', 'map-letter', 4)
      label(line.at(-1), route.to.entrance || route.to.title, 'map-label map-entrance', 25)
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
      view = panView(view, (before.x - after.x) / width, (before.y - after.y) / height)
      if (before.distance && after.distance)
        view = zoomView(view, after.distance / before.distance, (after.x - box.left) / width, (after.y - box.top) / height)
    } else if (pointers.size === 1) {
      view = panView(view, (last.x - event.clientX) / width, (last.y - event.clientY) / height)
    }
    draw()
  })
  for (const name of ['pointerup', 'pointercancel']) svg.addEventListener(name, event => pointers.delete(event.pointerId))

  return {
    show(next) {
      route = next
      parts = sections(next)
      current = null
      describe()
      fit(next.geometry.coordinates.map(project))
    },
    clear() {
      route = current = view = null
      parts = []
      pointers.clear()
      svg.replaceChildren()
      describe()
    },
    highlight(index) {
      current = index
      describe()
      draw()
    },
    fitRoute() { fit(route ? route.geometry.coordinates.map(project) : campusPoints()) },
    fitStep() {
      const part = current === null ? null : parts[current]
      if (part) fit(part.map(project))
    },
    canFitStep: () => current !== null && Boolean(parts[current]),
    zoom(factor) { if (view) { view = zoomView(view, factor); draw() } },
    pan(dx, dy) { if (view) { view = panView(view, dx, dy); draw() } },
    redraw: draw
  }
}
