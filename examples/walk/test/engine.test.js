import test from 'node:test'
import assert from 'node:assert/strict'
import {createEngine, directions} from '@aether/wayfinding'
import {campus, places, sampleRequest} from '../src/campus.js'

const engine = createEngine({...campus,request:sampleRequest})
const trip = {from:'gate',to:'library'}
test('walk both ways, including zero-meter ends and boundaries',async () => {
  for (const pair of [trip,{from:'library',to:'gate'}]) {
    for (const stepFree of [false,true]) {
      const r = await engine.route({...pair,stepFree})
      assert.equal(r.distance,stepFree ? 240 : 180)
      assert.equal(r.duration,stepFree ? 240 : 180)
      assert.match(r.notes[0],stepFree ? /east ramp/ : /six steps/)
      const guide = directions(r)
      guide.back()
      for (const step of r.steps) {
        assert.equal(guide.step,step)
        guide.next()
      }
      assert(guide.finished)
      assert.equal(guide.step.meters,0)
      guide.back()
      assert.equal(guide.index,r.steps.length-2)
    }
  }
})
test('different campus endpoint, encoded IDs, optional fields and one point',async () => {
  const endpoint = 'https://other.invalid/campus/walk'
  const from = 'A & B', to = 'hall/2?'
  const request = async url => {
    assert.equal(url.href,endpoint+'?from=A+%26+B&to=hall%2F2%3F&step_free=1')
    const route = await engine.route({...trip,stepFree:true})
    Object.assign(route.from,{id:from,entrance:null,arrival:null})
    route.to.id = to
    route.geometry.coordinates.length = 1
    return Response.json({version:1,status:'ok',route})
  }
  assert.equal((await createEngine({endpoint,request}).route({from,to,stepFree:true})).from.id,from)
})
test('invalid selection and unavailable routes',async () => {
  for (const [options,reason] of [
    [{from:' ',to:'library'},'invalid_request'],
    [{from:'gate',to:' gate '},'same_place'],
    [{from:'gate',to:'terrace'},'no_route'],
    [{from:'gate',to:'terrace',stepFree:true},'no_step_free_route']
  ]) await assert.rejects(engine.route(options),{reason})
})
test('reject malformed, mismatched, failed and unreachable results',async () => {
  for (const edit of [
    r=>r.steps=[], r=>r.to.id='wrong', r=>r.distance++, r=>r.step_free=true,
    r=>r.geometry.coordinates=[[181,0]], r=>r.notes=null
  ]) {
    const route = await engine.route(trip)
    edit(route)
    const request = async () => Response.json({version:1,status:'ok',route})
    await assert.rejects(createEngine({...campus,request}).route(trip),{reason:'unreachable'})
  }
  for (const request of [async()=>new Response('<html>'),async()=>{throw Error('offline')}])
    await assert.rejects(createEngine({...campus,request}).route(trip),{reason:'unreachable'})
})
test('unknown failure reason preserves server message',async () => {
  const request = async () => Response.json({version:1,status:'failed',reason:'new',message:'Path closed.'},{status:503})
  await assert.rejects(createEngine({...campus,request}).route(trip),{reason:'new',message:'Path closed.'})
})

const answering = (body, init) => createEngine({...campus,request:async () => Response.json(body,init)})

test('load places from the configured address and site',async () => {
  assert.deepEqual(await engine.places(),places)
  const urls = []
  const other = createEngine({
    endpoint:'https://other.invalid/walk/route', placesEndpoint:'https://other.invalid/walk/places',
    site:'north', request:async url => { urls.push(url.href); return sampleRequest(url) }
  })
  await other.places()
  await other.route(trip)
  assert.deepEqual(urls,[
    'https://other.invalid/walk/places?site=north',
    'https://other.invalid/walk/route?from=gate&to=library&site=north'
  ])
  assert.deepEqual(await answering({version:1,status:'ok',places:[]}).places(),[])
})
test('refuse unsupported or missing versions for places and routes',async () => {
  for (const version of [2,'1',undefined]) {
    for (const status of ['ok','failed']) {
      const other = answering({version,status,places,reason:'x',message:'y'})
      await assert.rejects(other.places(),{reason:'unsupported_version'})
      await assert.rejects(other.route(trip),{reason:'unsupported_version'})
    }
  }
})
test('failed place requests',async () => {
  for (const body of [{},{version:1,status:'ok'},{version:1,status:'ok',places:[{id:'a'}]}])
    await assert.rejects(answering(body).places(),{reason:'unreachable'})
  await assert.rejects(answering({version:1,status:'ok',places},{status:500}).places(),{reason:'unreachable'})
  await assert.rejects(answering({version:1,status:'failed',reason:'rate_limited',message:'Wait.'},
    {status:429,headers:{'Retry-After':'7'}}).places(),{reason:'rate_limited',retryAfter:7})
})
test('give up on a server that never answers, and honor a cancelled request',async () => {
  const silent = () => new Promise(() => {})
  await assert.rejects(createEngine({...campus,request:silent,timeout:10}).places(),{reason:'unreachable'})
  const stop = new AbortController()
  const pending = createEngine({...campus,request:silent}).route(trip,stop.signal)
  stop.abort()
  await assert.rejects(pending,{name:'AbortError'})
})
