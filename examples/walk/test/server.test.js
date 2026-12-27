import test from 'node:test'
import assert from 'node:assert/strict'
import {createEngine, createServerEngine} from '@aether/wayfinding'
import {testServer} from '../test-server.js'

test('versioned directory and both walks over local HTTP', async t => {
  let name = 'Library'
  const server = testServer(()=>name)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const base = 'http://127.0.0.1:'+server.address().port+'/!/aether-campus-wayfinding'
  const client = createServerEngine({base})
  assert.equal((await client.places())[1].title,name)
  name = 'Oak Library'
  assert.equal((await client.places())[1].title,name)
  for (const stepFree of [false,true]) {
    const walk = await client.route({from:'gate',to:'library',stepFree})
    assert.equal(walk.distance,stepFree ? 240 : 180)
    assert.equal(walk.to.title,name)
    assert.match(walk.notes[0],stepFree ? /ramp/ : /six steps/)
  }
  await assert.rejects(client.route({from:'gate',to:'missing'}),{reason:'unknown_place'})
  await assert.rejects(client.route({from:'gate',to:'terrace'}),{reason:'no_route'})
})

const base = 'https://example.invalid/test/'
test('reject unsupported versions, duplicates and bad servers',async()=>{
  assert.throws(()=>createServerEngine({base:'http://example.invalid/'}))
  for (const version of [null,undefined,2,'1']) {
    const client = createServerEngine({base,request:async()=>Response.json({version,status:'ok',places:[]})})
    await assert.rejects(client.places(),{reason:'version'})
    await assert.rejects(client.route({from:'a',to:'b'}),{reason:'version'})
  }
  const p = {id:'1',title:'Garden'}
  const request = async()=>Response.json({version:1,status:'ok',places:[p,p]})
  await assert.rejects(createServerEngine({base,request}).places(),{reason:'directory'})
  const offline = async()=>{throw Error()}
  await assert.rejects(createServerEngine({base,request:offline}).places(),{reason:'unreachable'})
})

test('a failure carries the directory page the server names, only as an absolute web address',async()=>{
  const failed = (directory_url,version) => async()=>Response.json({version,status:'failed',reason:'no_route',message:'No path.',directory_url},{status:404})
  for (const [sent,directoryUrl] of [
    ['https://campus.example/places','https://campus.example/places'],
    ['/campus/directory','https://example.invalid/campus/directory'],
    ['campus/directory','https://example.invalid/campus/directory'],
    [undefined,null],[null,null],[' ',null],[7,null],['http://[',null],
    ['javascript:alert(1)',null],['data:text/html,x',null],['tel:5550100',null]
  ]) {
    const told = {reason:'no_route',message:'No path.',directoryUrl}
    const client = createServerEngine({base,request:failed(sent,1)})
    await assert.rejects(client.places(),told)
    await assert.rejects(client.route({from:'a',to:'b'}),told)
    await assert.rejects(createEngine({endpoint:base+'route',request:failed(sent)}).route({from:'a',to:'b'}),told)
  }
  const offline = createServerEngine({base,request:async()=>{throw Error()}})
  await assert.rejects(offline.places(),{reason:'unreachable',directoryUrl:null})
})

test('respect retry delay per endpoint',async()=>{
  let calls = 0
  const client = createServerEngine({base,request:async()=>{
    calls++
    return Response.json({version:1,status:'failed',reason:'rate_limited',message:'Wait.',directory_url:'/places'},
      {status:429,headers:{'Retry-After':'30'}})
  }})
  for (let i=0;i<2;i++) await assert.rejects(client.places(),{reason:'rate_limited',directoryUrl:'https://example.invalid/places'})
  assert.equal(calls,1)
  await assert.rejects(client.route({from:'a',to:'b'}),{reason:'rate_limited'})
  assert.equal(calls,2)
})

test('report a limit whose body is not the contract\'s, and keep the server\'s own words when it is',async()=>{
  const headers = {'Retry-After':'30'}
  for (const body of ['<html>Slow down</html>','','{"message":"Too Many Attempts."}','{"version":2,"status":"failed"}']) {
    const client = createServerEngine({base,request:async()=>new Response(body,{status:429,headers})})
    const limit = {reason:'rate_limited',message:/^Too many requests/}
    await assert.rejects(client.places(),limit,body)
    await assert.rejects(client.route({from:'a',to:'b'}),limit,body)
  }
  const told = {version:1,status:'failed',reason:'rate_limited',message:'Wait half a minute.'}
  const client = createServerEngine({base,request:async()=>Response.json(told,{status:429,headers})})
  await assert.rejects(client.places(),{reason:'rate_limited',message:'Wait half a minute.'})
  const broken = createServerEngine({base,request:async()=>new Response('<html>',{status:503})})
  await assert.rejects(broken.places(),{reason:'unreachable'})
  const stopped = new AbortController(), reason = Error('stopped')
  const left = createServerEngine({base,request:async()=>{ stopped.abort(reason); return new Response('',{status:429,headers}) }})
  await assert.rejects(left.places(stopped.signal),error=>error === reason)
})
