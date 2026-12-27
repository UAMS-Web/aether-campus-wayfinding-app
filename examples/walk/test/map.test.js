import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {sections, projection, fitView, zoomView, panView, resizeView, walked, comesNear, closures, spaced, createMap} from '@aether/wayfinding/map'
import {campus, sampleRequest} from '../src/campus.js'
import campusMap from '../src/campus-map.js'
import {at} from '../src/linden.js'

const line = [[0,0],[1,0],[2,0],[3,0]]
const route = (...coordinates) => ({geometry:{coordinates:line},steps:coordinates.map(coordinate=>({coordinate}))})

test('each step covers the line up to where the next one begins', () => {
  assert.deepEqual(sections(route(0,0,2,3)), [[line[0]], line.slice(0,3), line.slice(2,4), [line[3]]])
})

test('a step without a usable coordinate is left undrawn', () => {
  assert.deepEqual(sections(route(undefined,0,3)), [null, line, [line[3]]])
  for (const bad of [-1,4,1.5,'1',null]) assert.deepEqual(sections(route(0,bad,3)), [null,null,[line[3]]], String(bad))
  assert.deepEqual(sections(route(2,1,3)), [null, line.slice(1,4), [line[3]]])
})

test('a fitted view holds every point in the shape of the screen', () => {
  for (const points of [[[0,0],[180,0]], [[0,0],[0,300]], [[5,5]]]) {
    const view = fitView(points, 1.5)
    assert(Math.abs(view.w / view.h - 1.5) < 1e-9)
    for (const [x,y] of points) assert(x > view.x && x < view.x + view.w && y > view.y && y < view.y + view.h)
  }
})

test('zoom holds its center and stays within limits, pan moves by view size', () => {
  const view = {x:0,y:0,w:200,h:100}
  assert.deepEqual(zoomView(view,2), {x:50,y:25,w:100,h:50})
  assert.equal(zoomView(view,1000).w, 40)
  assert.equal(zoomView(view,0.001).w, 2000)
  assert.deepEqual(panView(view,0.25,-0.5), {x:50,y:-50,w:200,h:100})
})

test('zooming a long route never moves the wrong way', () => {
  const long = fitView([[0,0],[3000,0]], 1.2)
  assert(long.w > 2000)
  assert(zoomView(long,1/1.5).w >= long.w)
  assert(zoomView(long,1.5).w < long.w && zoomView(long,1.5).w > long.w / 2)
  const near = zoomView(long,1.5,0.5,0.5,long.w)
  assert(Math.abs(zoomView(near,1/1.5,0.5,0.5,long.w).w - long.w) < 1e-9)
})

test('a new screen size keeps the center and the scale', () => {
  const view = resizeView({x:0,y:0,w:200,h:100}, {width:400,height:200}, {width:200,height:400})
  assert.deepEqual(view, {x:50,y:-50,w:100,h:200})
})

test('only the parts of a line that run along a way count as walked', () => {
  const line = [[0,0],[80,0],[80,-60]]
  assert.deepEqual(walked(line, [[0,0],[80,0]]), [[[0,0],[80,0]]])
  assert.deepEqual(walked(line, [[80,-60],[80,0]]), [[[80,0],[80,-60]]])
  assert.deepEqual(walked([[60,0],[100,0],[100,-50]], [[0,0],[100,0]]), [[[60,0],[100,0]]])
  // A way beside the line, branching off it, or crossing it is not walked.
  assert.deepEqual(walked([[0,0],[80,0]], [[79.5,0],[180,0]]), [], 'half a metre in common is a touch')
  for (const way of [[[80,0],[180,0]], [[0,-60],[80,-60]], [[0,-4],[80,-4]], [[40,0],[40,-8]], [[40,30],[40,-30]]])
    assert.deepEqual(walked(line, way), [], JSON.stringify(way))
})

test('a campus is near a walk that passes any part of its features', () => {
  const longWay = [[[0,0],[600,0]]]
  assert(comesNear([[300,0],[310,0]], longWay))
  assert(comesNear([[-900,100],[900,100]], [[[0,0]]]))
  assert(!comesNear([[5000,0],[5100,0]], longWay))
  // Two long segments that cross, with every end far from the other.
  assert(comesNear([[-900,0],[900,0]], [[[0,-900],[0,900]]]))
})

const length = lines => lines.reduce((sum, line) =>
  sum + line.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0), 0)
// `count` steps of a straight line between two points.
const fine = ([ax, ay], [bx, by], count) => Array.from({length:count+1}, (_, i) => [ax + (bx-ax)*i/count, ay + (by-ay)*i/count])

test('a path that only branches off or crosses is not walked, however finely it is drawn', () => {
  for (const degrees of [15, 20, 45, 80]) {
    const x = Math.cos(degrees*Math.PI/180), y = Math.sin(degrees*Math.PI/180)
    for (const way of [fine([0,0], [20*x,20*y], 100), fine([-20*x,-20*y], [20*x,20*y], 200)]) {
      assert.deepEqual(walked([[-50,0],[50,0]], way), [], degrees + ' degrees, fine way')
      assert.deepEqual(walked(fine([-50,0], [50,0], 500), [way[0], way.at(-1)]), [], degrees + ' degrees, fine route')
    }
  }
})

test('stairs that drift from the line, or are split by one of its points, are marked', () => {
  for (const way of [[[0,0],[100,1.5]], fine([0,0], [100,1.5], 100)])
    assert(Math.abs(length(walked([[0,0],[100,0]], way)) - 100/1.5) < 0.1)
  assert.deepEqual(walked([[0,0],[10,0],[20,0]], [[9.1,0],[10.9,0]]), [[[9.1,0],[10,0],[10.9,0]]])
})

test('short stairs between turns are marked over exactly their own length', () => {
  for (const height of [0.9, 1, 2, 3, 4, 5])
    assert.deepEqual(walked([[-20,0],[0,0],[0,height],[20,height]], [[0,0],[0,height]]), [[[0,0],[0,height]]])
  assert.deepEqual(walked([[0,20],[0,0],[3,0],[3,20]], [[0,0],[3,0]]), [[[0,0],[3,0]]])
  for (const count of [1, 4, 100])
    assert(Math.abs(length(walked([[-50,0],[50,0]], fine([0,0], [10,0], count))) - 10) < 0.01)
})

test('stairs are walked though the line has no point where they begin or end', () => {
  assert.deepEqual(walked([[0,0],[200,0]], [[80,0],[180,0]]), [[[80,0],[180,0]]])
  assert.deepEqual(walked([[100,0],[0,0]], [[40,0],[60,0]]), [[[60,0],[40,0]]])
  // A ramp drawn with points closer together than the tolerance, straight and curved.
  for (const way of [Array.from({length:21}, (_, i) => [i*0.8,0]),
    Array.from({length:33}, (_, i) => [10*Math.sin(i/32*Math.PI/2), 10*Math.cos(i/32*Math.PI/2)])])
    assert(length(walked(way, way)) > length([way]) - 0.01)
  // One segment over many short ones is one stretch, and slivers at either end are not lost.
  assert.deepEqual(walked([[0,0],[16,0]], Array.from({length:21}, (_, i) => [i*0.8,0])), [[[0,0],[16,0]]])
  assert.deepEqual(walked([[0,0],[10,0]], [[0,0],[0.3,0],[9.8,0],[10,0]]), [[[0,0],[10,0]]])
})

// Enough of an svg element for createMap to draw into.
function drawing() {
  const svg = {clientWidth: 560, clientHeight: 280, nodes: [], attributes: {},
    listeners: {}, setAttribute(key, value) { this.attributes[key] = value },
    addEventListener(name, listener) { this.listeners[name] = listener },
    getBoundingClientRect() { return {left: 0, top: 0} },
    append(node) { this.nodes.push(node) }, replaceChildren() { this.nodes = [] }}
  globalThis.document = {createElementNS: (ns, name) => ({name, attributes: {}, setAttribute(key, value) { this.attributes[key] = value }})}
  svg.named = name => svg.nodes.filter(n => n.attributes.class?.split(' ').includes(name))
  svg.width = () => Number(svg.attributes.viewBox.split(' ')[2])
  return svg
}
const walk = (to, ...coordinates) => ({from:{title:'Garden Gate'}, to, geometry:{coordinates}, steps:[]})

test('an end is named unless its place already is, and another campus is not drawn', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show(walk({title:'Health Center'}, at(0,0), at(80,0)))
  assert.deepEqual(svg.named('map-from'), [])
  assert.equal(svg.named('map-to')[0].textContent, 'Health Center')
  map.show(walk({title:'Library'}, at(5000,0), at(5100,0)))
  assert.deepEqual(svg.named('map-way'), [])
  assert.equal(svg.named('map-from')[0].textContent, 'Garden Gate')
  assert.equal(svg.named('map-to')[0].textContent, 'Library')
})

const closedWalk = closures => ({...walk({title:'Library'}, at(0,0), at(80,0), at(80,60), at(180,60)), closures})
const stairs = {name:'Library Stairs', geometry:{type:'LineString', coordinates:[at(80,0), at(180,0)]}}
const lift = {name:null, geometry:{type:'Point', coordinates:at(100,30)}}
const marks = ['map-closed','map-closed-crosses','map-closed-icon','map-closed-bar','map-closed-label']
const counts = svg => marks.map(name => svg.named(name).length)
const spoken = svg => svg.attributes['aria-label']

test('a closed line has crosses, an icon, a label and its name in the description', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show(closedWalk([stairs]))
  assert.deepEqual(counts(svg), [1,1,1,1,1])
  assert.equal(svg.named('map-closed-label')[0].textContent, 'Closed')
  assert(svg.named('map-closed-crosses')[0].attributes.d.split('M').length > 6)
  const [x,y] = projection(campusMap.origin)(at(130,0)), icon = svg.named('map-closed-icon')[0].attributes
  assert(Math.hypot(icon.cx - x, icon.cy - y) < 0.1, 'halfway along')
  assert.equal(spoken(svg), 'Campus map of the walk from Garden Gate to Library. Closed: Library Stairs')
  const xs = [...svg.named('map-closed-crosses')[0].attributes.d.matchAll(/M(\S+) /g)].map(m => (Number(m[1]) - icon.cx) * svg.clientWidth / svg.width())
  assert(xs.some(d => d < -13) && xs.some(d => d > 56) && !xs.some(d => d > 0 && d < 50), 'crosses stay off the word')
  map.highlight(0)
  assert.match(spoken(svg), /step 1 .*\. Closed: Library Stairs$/)
  map.show(closedWalk([]))
  assert.deepEqual(counts(svg), [0,0,0,0,0], 'the next route has none')
  map.show(closedWalk([stairs]))
  map.clear()
  assert.equal(spoken(svg), 'Campus map')
  assert.deepEqual(svg.nodes, [])
})

test('a closed point has the icon and label, and closures with no name are still described', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show(closedWalk([lift]))
  assert.deepEqual(counts(svg), [0,0,1,1,1])
  assert.match(spoken(svg), /Closed: a point with no name$/)
  const parts = {name:' ', geometry:{type:'MultiLineString', coordinates:[[at(80,0), at(90,0)], [at(100,0), at(180,0)]]}}
  map.show(closedWalk([parts, stairs, stairs]))
  assert.deepEqual(counts(svg), [4,4,3,3,3])
  assert.match(spoken(svg), /Closed: a path with no name, Library Stairs$/)
})

test('a closure is drawn on a route away from the bundled campus', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show({...walk({title:'Library'}, at(5000,0), at(5100,0)),
    closures:[{name:'Far Path', geometry:{type:'LineString', coordinates:[at(5000,20), at(5100,20)]}}]})
  assert.deepEqual(svg.named('map-way'), [])
  assert.deepEqual(counts(svg), [1,1,1,1,1])
})

const crosses = svg => svg.named('map-closed-crosses').flatMap(n => [...n.attributes.d.matchAll(/M(\S+) (\S+?)L(\S+) (\S+?)M/g)]
  .map(([, a, b, c, d]) => [(Number(a) + Number(c)) / 2, (Number(b) + Number(d)) / 2]))
const closedLine = (...coordinates) => ({name:'Path', geometry:{type:'LineString', coordinates}})

test('a closed path never covers the route or puts crosses on it', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  // The closed line shares the ramp the route walks, as on another floor, and goes on past it.
  map.show(closedWalk([closedLine(at(80,60), at(180,60), at(180,-60))]))
  const order = name => svg.nodes.findIndex(n => n.attributes.class === name)
  assert(order('map-closed') >= 0 && order('map-closed') < order('map-casing') && order('map-casing') < order('map-route'))
  const ramp = projection(campusMap.origin)(at(80,60))[1], px = svg.width() / svg.clientWidth
  assert(crosses(svg).length > 2 && crosses(svg).every(([, y]) => y - ramp > 5 * px))
})

test('the closed sign and its word are on screen, clear of both route ends and on the closed path', () => {
  const svg = drawing(), map = createMap(svg, campusMap), project = projection(campusMap.origin)
  svg.clientWidth = 340; svg.clientHeight = 300
  const px = () => svg.width() / svg.clientWidth, sign = () => svg.named('map-closed-icon')[0].attributes
  const check = (name, coordinates, geometry) => {
    map.show({...walk({title:'Library'}, ...coordinates.map(p => at(...p))), closures:[{name, geometry}]})
    const {cx, cy} = sign(), word = svg.named('map-closed-label')[0].attributes, tx = (word.x - cx)/px(), ty = (word.y - cy)/px()
    const from = {start:0, end:-38, middle:-19}[word['text-anchor']]
    const [x, y, w, h] = svg.attributes.viewBox.split(' ').map(Number)
    // The icon, and the word as wide as Chrome draws it.
    const boxes = [[-9, 9, -9, 9], [tx + from, tx + from + 38, ty - 9, ty + 2]].map(([a, b, c, d]) => [cx + a*px(), cx + b*px(), cy + c*px(), cy + d*px()])
    for (const [l, r, t, b] of boxes) {
      assert(l >= x && r <= x + w && t >= y && b <= y + h, name + ' on screen')
      for (const end of [coordinates[0], coordinates.at(-1)]) {
        const [ex, ey] = project(at(...end)), half = 9 * px()
        assert(r <= ex - half || l >= ex + half || b <= ey - half || t >= ey + half, name + ' clear of the markers')
      }
    }
    const [l, r, t, b] = boxes[1]
    const line = coordinates.map(p => project(at(...p)))
    assert(!line.slice(1).some(([bx, by], i) => Math.max(line[i][0], bx) > l && Math.min(line[i][0], bx) < r &&
      Math.max(line[i][1], by) > t && Math.min(line[i][1], by) < b), name + ' word off the route')
    return [cx, cy]
  }
  const path = (...points) => closedLine(...points.map(p => at(...p))).geometry
  const detour = [[0,0],[80,0],[80,60],[180,60]]
  check('middle off screen', detour, path([80,0],[180,0],[900,0]))
  check('only at the edge', detour, path([215,60],[215,-900]))
  check('beside the end', [[0,0],[130,0],[130,60],[180,60],[180,0]], path([130,0],[180,0]))
  check('beside a turn', detour, path([65,0],[65,60]))
  check('passing the end', detour, path([192,90],[192,30]))
  // Leaving the start away from the route, the sign stays on the closed path.
  const [west] = check('short, at the start', [[0,0],[180,0]], path([0,0],[-60,0]))
  assert(west < project(at(0,0))[0])
  // A closed point under a marker goes to a side the route does not take.
  for (const end of [[0,0],[180,60]]) {
    const point = {type:'Point', coordinates:at(...end)}
    const spot = check('point at an end', detour, point)
    const [ex, ey] = project(at(...end)), inward = end[0] ? -1 : 1
    assert(!((spot[0] - ex) * inward > 1 && Math.abs(spot[1] - ey) < 1), 'off the route')
  }
  assert(near(sign().r / px(), 9))
  map.zoom(3)
  assert(near(sign().r / px(), 9), 'after zooming')
})

test('a very long closure draws only the crosses on screen', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show(closedWalk([closedLine([-170,10], [170,10])]))
  assert(crosses(svg).length > 5 && crosses(svg).length < 100, String(crosses(svg).length))
})

test('a route with no closures draws and reads as before, and an unreadable one is left out', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  const shown = route => { map.show(route); return JSON.stringify([svg.nodes, svg.attributes]) }
  const plain = walk({title:'Library'}, at(0,0), at(80,0), at(80,60), at(180,60)), before = shown(plain)
  assert(!spoken(svg).includes('Closed'))
  const line = coordinates => [{name:'Path', geometry:{type:'LineString', coordinates}}]
  for (const bad of [undefined, null, [], 'x', 5, {}, [null], [5], [{}], [{name:'Path'}], [{name:'Path', geometry:null}],
    [{name:'Path', geometry:{type:'Polygon', coordinates:[[at(0,0),at(1,0),at(1,1),at(0,0)]]}}],
    [{name:'Path', geometry:{type:'Point', coordinates:null}}], [{name:'Path', geometry:{type:'Point', coordinates:['1',2]}}],
    [{name:'Path', geometry:{type:'MultiLineString', coordinates:null}}], [{name:'Path', geometry:{type:'MultiLineString', coordinates:[null,[]]}}],
    line(undefined), line([]), line([at(0,0)]), line([at(0,0),null]), line([at(0,0),[NaN,1]]), line([at(0,0),[0,91]])])
    assert.equal(shown({...plain, closures:bad}), before, JSON.stringify(bad))
  // One unreadable closure does not hide a good one, and a name that is not text is no name.
  assert.deepEqual(closures(closedWalk([null, {...stairs, name:7}])), [{name:null, lines:[stairs.geometry.coordinates], point:null}])
})

test('crosses are evenly spaced around bends and only where the view is', () => {
  const view = {x:-10, y:-10, w:120, h:120}
  assert.deepEqual(spaced([[0,0],[25,0],[25,25]], 10, view), [[5,0],[15,0],[25,0],[25,10],[25,20]])
  assert.deepEqual(spaced([[0,0],[0,0]], 10, view), [])
  assert.deepEqual(spaced([[0,500],[100,500]], 10, view), [])
  // Panning along a long line keeps the crosses where they were, and its length costs nothing.
  const long = spaced([[-1e7,0],[1e7,0]], 10, view)
  assert.deepEqual(long.map(p => Math.round(p[0]*1e6)/1e6), Array.from({length:12}, (_, i) => -5 + i*10))
})

test('after closing in on a long route, zooming out reaches the whole of it again', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show(walk({title:'Library'}, at(0,0), at(3000,0)))
  const whole = svg.width()
  map.zoom(1.5)
  map.zoom(1/1.5)
  assert(whole > 2000 && Math.abs(svg.width() - whole) < 1e-6, svg.width()+' '+whole)
})

// Redraws at a new screen size, as turning the phone does.
const turn = (svg, map) => { [svg.clientWidth, svg.clientHeight] = [svg.clientHeight, svg.clientWidth]; map.highlight(null) }
const pointer = (svg, name, pointerId, clientX, clientY) => svg.listeners['pointer' + name]({pointerId, clientX, clientY})
const near = (a, b) => Math.abs(a - b) < 1e-6

test('a route refitted after turning the screen can be zoomed out to again', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  ;[svg.clientWidth, svg.clientHeight] = [320, 640]
  map.show(walk({title:'Library'}, at(0,0), at(0,3000)))
  turn(svg, map)
  const whole = svg.width()
  map.zoom(1.5)
  map.zoom(1/1.5)
  assert(near(svg.width(), whole), svg.width()+' '+whole)
})

test('a view is refitted on a new size until the visitor moves it', () => {
  const fitted = act => {
    const svg = drawing(), map = createMap(svg, campusMap)
    map.show(walk({title:'Library'}, at(0,0), at(3000,0)))
    act(svg, map)
    const scale = svg.width() / svg.clientWidth
    turn(svg, map)
    return !near(svg.width() / svg.clientWidth, scale)
  }
  assert(fitted(() => {}))
  assert(fitted((svg, map) => map.zoom(1/1.5)), 'a zoom at its limit')
  assert(!fitted((svg, map) => map.pan(0.25, 0)), 'arrow pan')
  assert(!fitted(svg => { pointer(svg,'down',1,10,10); pointer(svg,'move',1,60,10) }), 'drag')
  assert(!fitted(svg => { pointer(svg,'down',1,100,100); pointer(svg,'down',2,200,100); pointer(svg,'move',2,300,100) }), 'pinch')
})

test('pinching out after closing in reaches the whole of a long route', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show(walk({title:'Library'}, at(0,0), at(3000,0)))
  const whole = svg.width()
  map.zoom(2)
  pointer(svg,'down',1,100,100); pointer(svg,'down',2,500,100); pointer(svg,'move',2,150,100)
  assert(near(svg.width(), whole), svg.width()+' '+whole)
})

test('a path name stands in for an end only when written near it', () => {
  const origin = [0,0], metre = 1/111320
  const campus = {origin, areas:[], places:[], ways:[{label:'Bell Walk', kind:'path', line:[[0,0],[500*metre,0]]}]}
  const svg = drawing(), map = createMap(svg, campus)
  map.show(walk({title:'Bell Walk'}, [0,0], [250*metre,0]))
  assert.deepEqual(svg.named('map-to'), [])
  map.show(walk({title:'Bell Walk'}, [0,0], [500*metre,0]))
  assert.equal(svg.named('map-to')[0].textContent, 'Bell Walk')
})

test('the whole route stays in reach after the screen is turned or one step is fitted', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  ;[svg.clientWidth, svg.clientHeight] = [320, 640]
  map.show({...walk({title:'Library'}, at(0,0), at(0,3000)), steps:[{coordinate:0},{coordinate:1}]})
  const metres = () => Number(svg.attributes.viewBox.split(' ')[3])
  map.zoom(1.5)
  turn(svg, map)
  for (let i = 0; i < 12; i++) map.zoom(1/1.5)
  assert(metres() >= 3000, 'after turning: ' + metres())
  map.highlight(1); map.fitStep()
  for (let i = 0; i < 16; i++) map.zoom(1/1.5)
  assert(metres() >= 3000, 'after a step: ' + metres())
})

test('rounding at the closest zoom does not stop a refit', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  ;[svg.clientWidth, svg.clientHeight] = [300, 246]
  map.show({...walk({title:'Library'}, at(0,0), at(80,0)), steps:[{coordinate:1}]})
  map.highlight(0); map.fitStep()
  map.zoom(1.5)
  turn(svg, map)
  assert(near(svg.width(), 40), String(svg.width()))
})

test('the map names all six places and the sample walks follow its paths', async () => {
  const names = [...campusMap.areas, ...campusMap.places].map(p => p.label)
  for (const name of ['Garden Gate','Library','Campus Cafe','Student Center','Bell Tower','Sun Terrace','Fountain']) assert(names.includes(name), name)
  const project = projection(campusMap.origin)
  const [x,y] = project(at(180,60))
  assert(Math.abs(x-180) < 0.5 && Math.abs(y+60) < 0.5)
  const edges = campusMap.ways.flatMap(w => [w.line, [...w.line].reverse()]).map(l => JSON.stringify(l))
  for (const [from,to] of [['gate','library'],['library','gate']]) for (const free of [false,true]) {
    const url = new URL(campus.endpoint)
    url.search = new URLSearchParams(free ? {from,to,step_free:'1'} : {from,to})
    const {route} = await (await sampleRequest(url)).json()
    const points = route.geometry.coordinates
    for (let i=1;i<points.length;i++) assert(edges.includes(JSON.stringify([points[i-1],points[i]])), from+' '+free+' '+i)
    assert.deepEqual(points.at(-1), [route.to.lng,route.to.lat])
    assert(sections(route).every(Boolean))
  }
})

test('without any page CSS every mark has its color, and the engine README lists each class', async () => {
  const readme = await readFile(new URL('../../../packages/engine/README.md', import.meta.url), 'utf8')
  const areas = [...campusMap.areas, {label:'Quad', kind:'plaza', ring:[at(300,0), at(320,0), at(320,20)]}]
  const svg = drawing(), map = createMap(svg, {...campusMap, areas}), drawn = new Set()
  // Down the stairs in two steps, the second a single point, past a closed path.
  const trip = {...walk({title:'Library', entrance:'South doors'}, at(0,0), at(80,0), at(180,0), at(180,60)), steps:[{coordinate:0},{coordinate:3}],
    closures:[{name:'East Ramp', geometry:{type:'LineString', coordinates:[at(80,60), at(180,60)]}}]}
  const paint = value => value !== undefined && value !== 'none'
  const check = () => {
    for (const {name, attributes:a} of svg.nodes) {
      assert(paint(a.stroke) || paint(a.fill), a.class + ' has no color')
      if (name === 'text') assert(paint(a.fill), a.class)
      for (const cls of a.class.split(' ')) drawn.add(cls)
    }
  }
  map.show(trip); check()
  for (const step of [0,1]) { map.highlight(step); check() }
  assert.equal(svg.named('map-route')[0].attributes.stroke, '#124c41')
  // Of two classes on one mark, the more particular one decides.
  for (const [cls, key, value] of [['map-over','stroke','#ffffff'], ['map-closed-label','fill','#a3141b'], ['map-entrance','fill','#8a3d0c'],
    ['map-way-label','font-weight','450'], ['map-building','fill','#cdbf9f'], ['map-garden','fill','#b9dba4'], ['map-plaza','fill','#dcd8c8']])
    assert.equal(svg.named(cls)[0].attributes[key], value, cls)
  map.show(walk({title:'Library'}, at(5000,0), at(5100,0))); check()
  assert(drawn.has('map-from') && drawn.has('map-to'))
  const kinds = areas.map(area => 'map-' + area.kind)
  for (const cls of drawn) assert(kinds.includes(cls) || readme.includes('`' + cls + '`'), cls + ' is not in the README')
})
