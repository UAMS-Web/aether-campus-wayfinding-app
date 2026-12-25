import {createEngine, directions} from './engine.js'
import {campus, sampleRequest} from './campus.js'
import {config} from './config.js'

const engine = createEngine(config.server
  ? {endpoint:config.server+'/route', placesEndpoint:config.server+'/places', site:config.site}
  : {...campus, request:sampleRequest})
const el = selector => document.querySelector(selector)
const put = (selector, value) => { el(selector).textContent = value }
const from = el('#from'), to = el('#to'), free = el('#free')
let guide, route, pending, loading
let places = [], blocked = false, retryAction

put('#campus', config.server ? config.name : campus.name)
el('.hint').hidden = !!config.server
el('small').textContent = config.server ? 'Campus server' : 'Sample campus'

const label = place => [place.title, place.floor].filter(Boolean).join(' · ')
const searches = new Map([[from,el('#from-search')], [to,el('#to-search')]])

// Show the places matching a list's search, keeping its selection if it still matches.
function fill(select, selected = select.value) {
  const words = searches.get(select).value.trim().toLowerCase().split(/\s+/)
  const matches = places.filter(place => {
    const haystack = (label(place)+' '+(place.category?.title ?? '')).toLowerCase()
    return words.every(word => haystack.includes(word))
  })
  select.replaceChildren(...matches.map(place => new Option(label(place),place.id)))
  if (matches.some(place => place.id === selected)) select.value = selected
  // Never swap another place in for one that has left the directory.
  else if (matches.length && selected && !places.some(place => place.id === selected)) {
    select.add(new Option('Choose a place',''),0)
    select.value = ''
  }
  if (!matches.length) select.add(new Option(places.length ? 'No matching places' : 'No places',''))
  update()
}
function update() {
  el('#find').disabled = blocked || !from.value || !to.value
}
function fail(message, retry) {
  el('#error').hidden = false
  put('#error',message)
  retryAction = retry
  el('#retry').hidden = !retry
}

// Read the directory again, so server changes show without a new build.
async function load() {
  loading?.abort()
  loading = new AbortController()
  const {signal} = loading
  const chosen = [from.value, to.value]
  el('#status').hidden = false
  put('#status','Loading places…')
  el('#retry').hidden = true
  el('#error').hidden = true
  try {
    const result = await engine.places(signal)
    if (signal.aborted) return
    places = result
    fill(from, chosen[0] || places[0]?.id)
    fill(to, chosen[1] || places[1]?.id)
    el('#status').hidden = !!places.length
    put('#status','This campus has no places listed yet.')
    return true
  } catch (error) {
    if (signal.aborted) return
    el('#status').hidden = true
    fail(error.message, load)
    wait(error.retryAfter)
  }
}
// A rate limited server says how long to wait before asking again.
function wait(seconds) {
  if (!seconds) return
  const block = value => {
    blocked = el('#retry').disabled = el('#refresh').disabled = value
    update()
  }
  block(true)
  setTimeout(() => block(false), seconds * 1000)
}

function reset() {
  pending?.abort()
  update()
  // With no places, or while the server says to wait, the message stays.
  if (places.length && !blocked) {
    el('#error').hidden = true
    el('#retry').hidden = true
  }
  el('#trip').hidden = true
  el('#plan').hidden = false
  route = guide = null
}
el('form').onchange = reset
el('form').oninput = event => {
  for (const [select,search] of searches) {
    if (event.target !== search || !places.length) continue
    reset()
    fill(select)
  }
}
el('#swap').onclick = () => {
  const [start, end] = [from.value, to.value]
  for (const search of searches.values()) search.value = ''
  fill(from, end)
  fill(to, start)
  reset()
}
el('#edit').onclick = () => { reset(); from.focus() }
el('#retry').onclick = () => retryAction()
el('#refresh').onclick = () => { reset(); load() }
function add(parent, tag, value) {
  const node = document.createElement(tag)
  node.textContent = value
  el(parent).append(node)
}
el('form').onsubmit = async event => {
  event.preventDefault()
  reset()
  pending = new AbortController()
  const {signal} = pending
  el('#find').disabled = true
  try {
    const result = await engine.route({from:from.value,to:to.value,stepFree:free.checked},signal)
    if (signal.aborted) return
    route = result
    guide = directions(route)
    put('#kind',route.step_free ? 'Step-free walk' : 'Standard walk')
    put('#title',route.from.title+' → '+route.to.title)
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
    el('#plan').hidden = true
    el('#trip').hidden = false
    overview()
  } catch (error) {
    if (signal.aborted) return
    // A place that has gone from the directory leaves the lists on reload.
    // A failed reload shows its own message and retry.
    if (error.reason === 'unknown_place' && !await load()) return
    if (signal.aborted) return
    const again = ['unreachable','unavailable','rate_limited'].includes(error.reason)
    fail(error.message, again && (() => el('form').requestSubmit()))
    wait(error.retryAfter)
  } finally {
    if (!signal.aborted) update()
  }
}
function overview() {
  el('#overview').hidden = false
  el('#walk').hidden = true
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
  put('#next',guide.finished ? 'Finish' : 'Next →')
  el('article').focus()
}
el('#start').onclick = render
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
load()
