import {createEngine, directions} from './engine.js'
import {campus, sampleRequest} from './campus.js'

const engine = createEngine({endpoint:campus.endpoint, request:sampleRequest})
const el = selector => document.querySelector(selector)
const put = (selector, value) => { el(selector).textContent = value }
const from = el('#from'), to = el('#to'), free = el('#free')
let guide, route, pending

put('#campus', campus.name)
for (const place of campus.places) {
  for (const select of [from,to]) select.add(new Option(place.title,place.id))
}
to.selectedIndex = 1

function reset() {
  pending?.abort()
  el('#find').disabled = false
  el('#error').hidden = true
  el('#trip').hidden = true
  el('#plan').hidden = false
  route = guide = null
}
el('form').onchange = reset
el('#swap').onclick = () => {
  const old = from.value
  from.value = to.value
  to.value = old
  reset()
}
el('#edit').onclick = () => { reset(); from.focus() }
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
    el('#error').hidden = false
    put('#error',error.message)
  } finally {
    if (!signal.aborted) el('#find').disabled = false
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
