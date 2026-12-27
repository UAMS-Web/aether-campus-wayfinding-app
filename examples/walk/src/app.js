import {createEngine, createServerEngine, directions, placeCategories, placeCategory, placeFromCode, searchPlaces} from './engine.js'
import {campus, sampleRequest} from './campus.js'
import {createMap, closures} from './map.js'
import campusMap from './campus-map.js'

const base = document.querySelector('meta[name="campus-api"]')?.content
const engine = base ? createServerEngine({base}) : createEngine({endpoint:campus.endpoint, request:sampleRequest})
const el = selector => document.querySelector(selector)
const put = (selector, value) => { el(selector).textContent = value }
// A screen reader reads an arrow aloud, so text that holds one gets a name without it.
function name(selector, words, spoken) {
  put(selector,words)
  el(selector).setAttribute('aria-label',spoken)
}
const from = el('#from'), to = el('#to'), free = el('#free')
let guide, route, pending, scan, loading = false   // pending and scan stop a request and a scan under way
const map = createMap(el('#map'), campusMap)

put('#campus', document.querySelector('meta[name="campus-name"]')?.content || campus.name)
const reload = el('#reload')
let directory = []
const detail = place => place ? [placeCategory(place)?.title,place.floor].filter(Boolean).join(' · ') : ''
// A long name can hide the rest of the chosen entry, so its category and floor are written under it too.
const describe = select => put('#about-'+select.id,detail(directory.find(p=>p.id===select.value)))
const picked = new Map()   // the last place each list had selected, kept while a search matches nothing
// Typing takes the best match. Otherwise the place shown stays chosen for as long as it is listed.
function populate(select, best = false) {
  const search = el('#search-'+select.id).value, category = el('#category-'+select.id).value
  if (select.value) picked.set(select,select.value)
  const found = searchPlaces(directory,{search,category})
  select.replaceChildren(...found.map(p =>
    new Option([p.title,detail(p)].filter(Boolean).join(' · '),p.id)))
  if (!found.length) select.add(new Option('No matches',''))
  if (!best && found.some(p=>p.id===picked.get(select))) select.value = picked.get(select)
  describe(select)
  return found.length
}
for (const select of [from,to]) {
  const search = el('#search-'+select.id), status = el('#found-'+select.id)
  const filter = best => {
    reset(select === to)
    const count = populate(select,best)
    const words = !count ? 'No places match. Try another word or category.' : count === 1 ? '1 place' : count+' places'
    // Written only when it changes, so a screen reader is not given the same count at every key.
    if (status.textContent !== words) status.textContent = words
  }
  search.oninput = () => filter(Boolean(search.value.trim()))
  el('#category-'+select.id).onchange = () => filter(false)
  select.onchange = () => describe(select)
}
function showPlaces(places) {
  directory = places
  const [start,end] = [from,to].map(select => select.value || picked.get(select))
  for (const select of [from,to]) {
    const category = el('#category-'+select.id), categories = placeCategories(places)
    el('#search-'+select.id).value = ''
    category.replaceChildren(new Option('All categories',''),...categories.map(c=>new Option(c.title,c.slug)))
    category.hidden = !categories.length
    put('#found-'+select.id,'')
    populate(select)
  }
  // Both ends on one place: move the end whose own place is gone, or the destination.
  if (from.value === to.value) {
    const moved = to.value === end && from.value !== start ? from : to
    moved.selectedIndex = moved.selectedIndex ? 0 : 1
    describe(moved)
  }
}
// The tapped buttons stay enabled while they work, because disabling one takes the focus from it.
async function refresh() {
  if (loading) return
  loading = true
  reset()
  el('fieldset').disabled = true
  put('#loaded','Loading places…')
  try {
    const places = await engine.places()
    if (places.length < 2) throw Error('At least two places are needed to plan a walk.')
    showPlaces(places)
    el('fieldset').disabled = false
    put('#reload','Refresh places')
    put('#loaded',places.length+' places loaded.')
  } catch (error) {
    put('#loaded','')
    showError(error)
    put('#reload','Retry loading places')
  } finally {
    loading = false
  }
}
if (base) {
  put('header small','Server')
  el('.hint').hidden = false
  put('.hint','Refresh places to see campus changes.')
  reload.hidden = false
  reload.onclick = () => {
    reload.focus()
    refresh()
  }
  refresh()
} else showPlaces(campus.places)

// Only a change to the start stops a scan under way, since a scan sets nothing else.
function reset(keepScan = false) {
  pending?.abort()
  pending = null
  put('#finding','')
  put('#swapped','')
  if (!keepScan || !scan) {
    scan?.abort()
    scanned('')
  }
  if (base) name('#find','Show directions →','Show directions')
  el('#error').hidden = true
  el('#trip').hidden = true
  el('#plan').hidden = false
  route = guide = null
  map.clear()
}
el('form').onchange = event => reset(!event.target.id.endsWith('from'))
function scanned(words, failed = false) {
  el('#scanned').classList.toggle('failed',failed)
  put('#scanned',words)
}
// The phone's scanner plugin, which a browser does not have. Capacitor puts it here without a bundler.
const scanner = window.Capacitor?.Plugins?.CapacitorBarcodeScanner
el('#scan').hidden = !scanner
el('#scan').onclick = async () => {
  if (scan) return
  // Leaving a field reports its change now, not when the scanner covers the page.
  el('#scan').focus()
  reset()
  scan = new AbortController()
  const {signal} = scan
  try {
    // The native method takes every value; 0 is a QR code, 1 the back camera and 3 any orientation.
    const {ScanResult} = await scanner.scanBarcode({
      hint:0, cameraDirection:1, scanOrientation:3, scanButton:false, scanText:' ',
      scanInstructions:'Point the camera at the code.', cancelButtonAccessibilityLabel:'Cancel scan',
      torchButtonOnAccessibilityLabel:'Light is on', torchButtonOffAccessibilityLabel:'Light is off'
    })
    if (signal.aborted) return
    scanned('Checking the code…')
    const id = base ? await engine.placeFromCode(ScanResult,signal) :
      await placeFromCode(ScanResult,{server:campus.endpoint,anchors:async () => campus.anchors})
    const place = directory.find(p => p.id === id)
    if (!place) throw Error('This code marks a place that is not in your list. Refresh places and scan again.')
    // A search or category left on the start could hide the place.
    for (const field of ['#search-from','#category-from']) el(field).value = ''
    put('#found-from','')
    populate(from)
    from.value = id
    describe(from)
    scanned('Start set to '+place.title+'.'+(to.value === id ? ' It is also your destination, so choose another.' : ''))
  } catch (error) {
    if (signal.aborted) return
    if (error.code === 'OS-PLUG-BARC-0006') return scanned('')   // the visitor closed the scanner
    if (error.code === 'OS-PLUG-BARC-0007')
      return scanned('The camera is not available to this app. Allow it in your phone’s settings, or choose your start from the list.',true)
    scanned(error.code ? 'The code could not be scanned. Try again, or choose your start from the list.' : error.message,true)
    linkDirectory('#scanned',error)
  } finally {
    scan = null
  }
}
el('#swap').onclick = () => {
  const [old,destination] = [from,to].map(select => select.value || picked.get(select))
  showPlaces(directory)
  from.value = destination
  to.value = old
  for (const select of [from,to]) describe(select)
  reset()
  const [start,end] = [from,to].map(select => directory.find(p => p.id === select.value)?.title)
  put('#swapped','Swapped. Start: '+start+'. Destination: '+end+'.')
}
el('#edit').onclick = () => { reset(); from.focus() }
function add(parent, tag, value) {
  const node = document.createElement(tag)
  node.textContent = value
  el(parent).append(node)
  return node
}
function linkDirectory(parent, {directoryUrl}) {
  if (directoryUrl) Object.assign(add(parent,'a','Open the campus directory'),{href:directoryUrl,target:'_blank',rel:'noopener'})
}
function showError(error) {
  put('#error',error.message)
  linkDirectory('#error',error)
  el('#error').hidden = false
}
el('form').onsubmit = async event => {
  event.preventDefault()
  // Leaving a field reports its change now. Later, it would clear the route that was found.
  el('#find').focus()
  if (pending) return
  reset()
  pending = new AbortController()
  const {signal} = pending
  put('#finding','Finding directions…')
  try {
    const result = await engine.route({from:from.value,to:to.value,stepFree:free.checked},signal)
    if (signal.aborted) return
    route = result
    guide = directions(route)
    put('#kind',route.step_free ? 'Step-free walk' : 'Standard walk')
    name('#title',route.from.title+' → '+route.to.title,route.from.title+' to '+route.to.title)
    put('#stats',route.distance+' m  ·  '+Math.ceil(route.duration/60)+' min  ·  '+route.steps.length+' steps')
    el('#warnings').replaceChildren()
    el('#warnings').hidden = !route.notes.length
    if (route.notes.length) add('#warnings','strong','Before you go')
    for (const note of route.notes) add('#warnings','p',note)
    el('#ends').replaceChildren()
    for (const end of [route.from,route.to]) {
      add('#ends','strong',[end.title,end.entrance].filter(Boolean).join(' · '))
      if (end.arrival) add('#ends','p',end.arrival)
    }
    el('#key-closed').hidden = !closures(route).length
    el('#plan').hidden = true
    el('#trip').hidden = false
    overview()
    map.show(route)
  } catch (error) {
    if (signal.aborted) return
    showError(error)
    if (base) name('#find','Try again','Try again')
  } finally {
    if (!signal.aborted) {
      pending = null
      put('#finding','')
    }
  }
}
function overview() {
  el('#overview').hidden = false
  el('#walk').hidden = true
  el('#fit-step').hidden = true
  map.highlight(null)
  el('#title').focus()
}
function render() {
  el('#overview').hidden = true
  el('#walk').hidden = false
  el('progress').max = route.steps.length
  el('progress').value = guide.index + 1
  put('#position','Step '+(guide.index + 1)+' of '+route.steps.length)
  put('h2',guide.step.instruction)
  put('#length',guide.step.meters ? guide.step.meters+' m' : guide.finished ? 'Destination' : 'Starting point')
  name('#next',...(guide.finished ? ['Finish','Finish'] : ['Next →','Next']))
  map.highlight(guide.index)
  el('#fit-step').hidden = !map.canFitStep()
  el('article').focus()
}
el('#start').onclick = render
el('#zoom-in').onclick = () => map.zoom(1.5)
el('#zoom-out').onclick = () => map.zoom(1/1.5)
for (const [name,dx,dy] of [['left',-1,0],['up',0,-1],['down',0,1],['right',1,0]])
  el('#pan-'+name).onclick = () => map.pan(dx/4,dy/4)
el('#fit-route').onclick = () => map.fitRoute()
el('#fit-step').onclick = () => map.fitStep()
el('#next').onclick = () => {
  if (guide.finished) return el('#edit').click()
  guide.next()
  render()
}
el('#back').onclick = () => {
  if (!guide.index) return overview()
  guide.back()
  render()
}
