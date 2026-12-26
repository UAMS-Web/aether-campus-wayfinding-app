import {chromium} from './work/examples/walk/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createServerEngine} from './work/packages/engine/index.js'
const home='http://127.0.0.1:4191'
const engine=createServerEngine({base:home+'/!/aether-campus-wayfinding/'})
const places=await engine.places()
assert.deepEqual(places.map(p=>p.id).sort(),['cafe','gate','library','student','terrace','tower'])
for(const [to,stepFree,reason] of [['tower',true,'no_step_free_route'],['terrace',false,'no_route'],['terrace',true,'no_route']])await assert.rejects(engine.route({from:'gate',to,stepFree}),{reason})
for(const to of ['student','cafe','tower'])assert((await engine.route({from:'gate',to})).distance>0)
const browser=await chromium.launch({channel:'chrome'})
const set=mode=>execFileSync('python3',['campus.py',mode])
try{
 const p=await browser.newPage({viewport:{width:375,height:780},hasTouch:true})
 p.setDefaultTimeout(6000)
 await p.goto(home)
 await p.waitForSelector('#find:enabled')
 await p.selectOption('#from','gate')
 await p.selectOption('#to','library')
 const route=async (meters,door)=>{
   const reply=p.waitForResponse(r=>r.url().includes('/route?'))
   await p.tap('#find')
   const {route:r}=await (await reply).json()
   await p.waitForSelector('#start')
   assert.equal(r.distance,meters)
   assert.equal(r.steps.reduce((sum,s)=>sum+s.meters,0),meters)
   assert.ok((await p.innerText('#stats')).includes(meters+' m'))
   assert.ok((await p.innerText('#ends')).includes(door))
   if(r.notes.length) assert.ok((await p.innerText('#warnings')).includes(r.notes[0]))
   console.log(r.from.title,r.to.title,door,r.distance,r.duration,r.notes)
   await p.tap('#start')
   for(const step of r.steps){
     assert.equal(await p.innerText('h2'),step.instruction)
     await p.tap('#next')
   }
   return r
 }
 const direct=await route(180,'South doors')
 assert.match(direct.notes.join(' '),/steps/)
 set('close')
 const detour=await route(300,'South doors')
 assert.notDeepEqual(detour.geometry,direct.geometry)
 assert.match(JSON.stringify(detour.steps),/Library Loop/)
 set('open')
 assert.deepEqual((await route(180,'South doors')).geometry,direct.geometry)
 await p.tap('#free')
 await route(240,'East doors')
 await p.tap('#swap')
 await route(240,'East doors')
 await p.tap('#free')
 await route(180,'South doors')
 console.log('PASS six places, errors, detour, restoration, both directions')
} finally {set('open');await browser.close()}
