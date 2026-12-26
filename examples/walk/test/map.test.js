import test from 'node:test'
import assert from 'node:assert/strict'
import {sections, projection, fitView, zoomView, panView, resizeView, walked, comesNear, createMap} from '@aether/wayfinding/map'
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
  for (const way of [[[80,0],[180,0]], [[0,-60],[80,-60]], [[0,-4],[80,-4]], [[40,0],[40,-8]], [[40,30],[40,-30]]])
    assert.deepEqual(walked(line, way), [], JSON.stringify(way))
})

test('a campus is near a walk that passes any part of its features', () => {
  const longWay = [[[0,0],[600,0]]]
  assert(comesNear([[300,0],[310,0]], longWay))
  assert(comesNear([[-900,100],[900,100]], [[[0,0]]]))
  assert(!comesNear([[5000,0],[5100,0]], longWay))
})

// Enough of an svg element for createMap to draw into.
function drawing() {
  const svg = {clientWidth: 560, clientHeight: 280, nodes: [], attributes: {},
    setAttribute(key, value) { this.attributes[key] = value }, addEventListener() {},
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

test('after closing in on a long route, zooming out reaches the whole of it again', () => {
  const svg = drawing(), map = createMap(svg, campusMap)
  map.show(walk({title:'Library'}, at(0,0), at(3000,0)))
  const whole = svg.width()
  map.zoom(1.5)
  map.zoom(1/1.5)
  assert(whole > 2000 && Math.abs(svg.width() - whole) < 1e-6, svg.width()+' '+whole)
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
