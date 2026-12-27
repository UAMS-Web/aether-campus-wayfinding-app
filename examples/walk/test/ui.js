import {chromium} from 'playwright-core'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'

test('bundled walk on a narrow screen with a renamed campus', async t => {
  const browser = await chromium.launch({channel:'chrome'})
  t.after(() => browser.close())
  const p = await browser.newPage({viewport:{width:320,height:640},hasTouch:true})
  p.setDefaultTimeout(3000)
  const errors = []
  p.on('pageerror',e => errors.push(e.message))
  await p.route('**/*',async route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://walk.test') {
      errors.push(url.origin)
      return route.abort()
    }
    if (url.pathname === '/campus.js') {
      const src = await readFile('www/campus.js','utf8')
      return route.fulfill({contentType:'text/javascript',body:src.replace('Linden College','Sample Park').replace("entrance:'Iron arch'",'entrance:null')})
    }
    await route.fulfill({path:'www'+(url.pathname === '/' ? '/index.html' : url.pathname)})
  })
  await p.goto('https://walk.test/')
  const tap = selector => p.tap(selector)
  const read = async selector => {
    await p.waitForSelector(selector)
    return p.innerText(selector)
  }
  assert.equal(await read('#campus').then(s=>s.toLowerCase()),'sample park')
  const viewBox = () => p.getAttribute('#map','viewBox').then(v=>v.split(' ').map(Number))
  const points = cls => p.locator('#map .'+cls).evaluate(e=>e.getAttribute('points'))
  for (const free of [false,true]) {
    if (free) await tap('#free')
    await tap('#find')
    assert.match(await read('#stats'),free ? /240 m.*4 min/ : /180 m.*3 min/)
    assert.match(await read('#warnings'),free ? /east ramp/ : /six steps/)
    assert.match(await read('#ends'),free ? /East doors/ : /South doors/)
    assert.equal(await p.getAttribute('#map .map-route','data-points'), free ? '4' : '3')
    assert.equal(await p.locator('#map .map-current, #map .map-current-point').count(), 0)
    // The walked stairs or ramp are marked over the route, and no other path is.
    assert.equal(await p.locator('#map .map-over').count(), 1)
    assert.equal(await p.locator('#map .map-over.map-ramp').count(), free ? 1 : 0)
    assert.match(await p.textContent('#map'), free ? /East doors/ : /South doors/)
    for (const name of ['Garden Gate','Library','Campus Cafe','Student Center','Bell Tower','Sun Terrace','Library Stairs','East Ramp','Fountain'])
      assert((await p.textContent('#map')).includes(name), name)
    const fitted = await viewBox()
    await tap('#zoom-in')
    assert((await viewBox())[2] < fitted[2])
    for (const [button, axis, sign] of [['left',0,-1],['right',0,1],['up',1,-1],['down',1,1]]) {
      const before = await viewBox()
      await tap('#pan-'+button)
      assert.equal(Math.sign((await viewBox())[axis] - before[axis]), sign, button)
    }
    const near = await viewBox()
    await tap('#zoom-out')
    assert((await viewBox())[2] > near[2])
    await tap('#fit-route')
    // Dragging the map to the right brings what is on its left into view.
    await p.locator('#map').scrollIntoViewIfNeeded()
    const box = await p.locator('#map').boundingBox()
    await p.mouse.move(box.x + 100, box.y + 100)
    await p.mouse.down()
    await p.mouse.move(box.x + 160, box.y + 100)
    await p.mouse.up()
    assert((await viewBox())[0] < fitted[0])
    await tap('#fit-route')
    // A turned phone keeps the scale: meters per pixel on both axes stay equal.
    const scale = async () => {
      const [,, w, h] = await viewBox(), size = await p.locator('#map').boundingBox()
      return [w / size.width, h / size.height]
    }
    await p.setViewportSize({width:640,height:360})
    await p.waitForFunction(() => Number(document.querySelector('#map').getAttribute('viewBox').split(' ')[2]) > 0)
    await p.waitForTimeout(100)
    // Not moved yet, so the whole route is fitted again: both ends stay in view.
    const inView = () => p.locator('#map').evaluate(svg => {
      const [x,y,w,h] = svg.getAttribute('viewBox').split(' ').map(Number)
      return [...svg.querySelectorAll('.map-start, .map-end')].map(e => e.getBBox())
        .every(b => b.x >= x && b.y >= y && b.x + b.width <= x + w && b.y + b.height <= y + h)
    })
    await tap('#fit-route')
    await p.setViewportSize({width:320,height:640})
    await p.waitForTimeout(100)
    assert(await inView())
    // Once moved, the visitor's scale is kept.
    await tap('#zoom-in')
    const [zoomed] = await scale()
    await p.setViewportSize({width:640,height:360})
    await p.waitForTimeout(100)
    for (const value of await scale()) assert(Math.abs(value - zoomed) / zoomed < 0.02, value+' '+zoomed)
    await p.setViewportSize({width:320,height:640})
    await p.waitForTimeout(100)
    await tap('#fit-route')
    assert.deepEqual(await viewBox(), fitted)
    await tap('#start')
    await tap('#back')
    await tap('#start')
    await tap('#next')
    await tap('#back')
    const n = free ? 5 : 4
    for (let i=1;i<=n;i++) {
      assert.equal((await read('#position')).toLowerCase(),'step '+i+' of '+n)
      assert(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
      if (i===n) assert.equal(await read('#next'),'Finish')
      const whole = (await points('map-route')).split(' ')
      const current = p.locator('#map .map-current, #map .map-current-point')
      assert.equal(await current.count(), 1)
      if (i>1 && i<n) {
        assert.equal(await points('map-current'), whole.slice(i-2 < 0 ? 0 : i-2, i).join(' '))
        const all = await viewBox()
        await tap('#fit-step')
        assert.notDeepEqual(await viewBox(), all)
        await tap('#fit-route')
      }
      await tap('#next')
    }
  }
  await tap('#swap')
  await tap('#find')
  assert.match(await read('#title'),/Library → Garden Gate/)
  // The gate has no named entrance here, so its name is not printed a second time.
  assert.equal(await p.locator('#map .map-to').count(), 0)
  const reversed = (await points('map-route')).split(' ')
  await tap('#edit')
  assert.equal(await p.locator('#map *').count(), 0)
  await tap('#swap')
  await tap('#find')
  await p.waitForSelector('#start')
  assert.deepEqual((await points('map-route')).split(' '), reversed.slice().reverse())
  await tap('#edit')
  await tap('#swap')
  await tap('#find')
  await p.waitForSelector('#start')
  assert.equal(await p.textContent('#map .map-from'), 'East doors')
  await tap('#edit')
  await p.selectOption('#to','library')
  await tap('#find')
  assert.match(await read('#error'),/different/)
  await p.selectOption('#to','terrace')
  await tap('#find')
  assert.match(await read('#error'),/No step-free/)
  assert.equal(await p.locator('#map *').count(), 0)
  await tap('#free')
  await tap('#find')
  assert.match(await read('#error'),/closed/)
  await p.selectOption('#to','gate')
  await tap('#find')
  await p.waitForSelector('#start')
  assert(!await p.isVisible('#error'))
  assert.deepEqual(errors,[])
})

import {testServer} from '../test-server.js'

test('a closure is marked, explained in the key and named, and an unreadable one leaves the walk usable', async t => {
  const browser = await chromium.launch({channel:'chrome'})
  t.after(() => browser.close())
  const at = [[-19.9992693,10],[-19.9983559,10]]
  const good = [{name:'Library Stairs',geometry:{type:'LineString',coordinates:at}}]
  for (const [closures, marks] of [[good,1], [[],0], ['broken',0], [[{name:'Library Stairs',geometry:{type:'LineString',coordinates:[at[0],null]}}],0]]) {
    const p = await browser.newPage({viewport:{width:320,height:640},hasTouch:true})
    p.setDefaultTimeout(3000)
    const errors = []
    p.on('pageerror',e => errors.push(e.message))
    await p.route('**/*',async route => {
      const url = new URL(route.request().url())
      if (url.pathname === '/campus.js') {
        const src = await readFile('www/campus.js','utf8')
        const body = src.replace("Response.json({status:'ok',route})","Response.json({status:'ok',route:{...route,closures:"+JSON.stringify(closures)+'}})')
        assert.notEqual(body, src)
        return route.fulfill({contentType:'text/javascript',body})
      }
      await route.fulfill({path:'www'+(url.pathname === '/' ? '/index.html' : url.pathname)})
    })
    await p.goto('https://walk.test/')
    await p.tap('#free')
    await p.tap('#find')
    await p.waitForSelector('#start')
    for (const mark of ['crosses','icon','label']) assert.equal(await p.locator('#map .map-closed-'+mark).count(), marks, mark)
    assert.equal(await p.isVisible('#key-closed'), marks === 1)
    assert.equal(/closed/.test(await p.innerText('.key')), marks === 1)
    assert.equal(await p.getAttribute('#map','aria-label'), 'Campus map of the walk from Garden Gate to Library'+(marks ? '. Closed: Library Stairs' : ''))
    if (marks && process.env.SHOT) await p.locator('.map').screenshot({path:process.env.SHOT})
    await p.tap('#start')
    for (let i=0;i<4;i++) await p.tap('#next')
    assert.equal(await p.innerText('#next'),'Finish')
    assert.equal(/Closed: Library Stairs$/.test(await p.getAttribute('#map','aria-label')), marks === 1)
    assert(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors,[])
    await p.close()
  }
})

test('written directions work when steps carry no usable coordinate', async t => {
  const browser = await chromium.launch({channel:'chrome'})
  t.after(() => browser.close())
  const p = await browser.newPage({viewport:{width:360,height:760},hasTouch:true})
  p.setDefaultTimeout(3000)
  const errors = []
  p.on('pageerror',e => errors.push(e.message))
  await p.route('**/*',async route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/campus.js') {
      const src = await readFile('www/campus.js','utf8')
      return route.fulfill({contentType:'text/javascript',body:src.replace('({meters,instruction,coordinate})','({meters,instruction})')})
    }
    await route.fulfill({path:'www'+(url.pathname === '/' ? '/index.html' : url.pathname)})
  })
  await p.goto('https://walk.test/')
  await p.tap('#find')
  await p.tap('#start')
  await p.tap('#next')
  assert.match(await p.innerText('h2'),/lime trees/)
  assert.equal(await p.locator('#map .map-route').count(), 1)
  assert.equal(await p.locator('#map .map-current, #map .map-current-point').count(), 0)
  assert(!await p.isVisible('#fit-step'))
  assert.match(await p.getAttribute('#map','aria-label'), /cannot be shown/)
  assert.deepEqual(errors,[])
})

test('places are searched by name, category and floor the same way offline and from a server', async t => {
  const server = testServer(()=>'Library')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  for (const home of ['https://walk.test','http://127.0.0.1:'+server.address().port]) {
    const p = await browser.newPage({viewport:{width:320,height:640},hasTouch:true})
    p.setDefaultTimeout(3000)
    const errors = []
    p.on('pageerror',e => errors.push(e.message))
    await p.route('https://walk.test/**',route => {
      const {pathname} = new URL(route.request().url())
      return route.fulfill({path:'www'+(pathname === '/' ? '/index.html' : pathname)})
    })
    await p.goto(home)
    await p.waitForSelector('#find:enabled')
    const gate = 'Garden Gate · Outdoors', library = 'Library · Study spaces · Level 1', terrace = 'Sun Terrace · Outdoors'
    const state = async () => [await p.locator('#from option').allTextContents(), await p.textContent('#found-from')]
    assert.deepEqual(await state(), [[gate,library,terrace], ''], home)
    assert.deepEqual(await p.locator('#category-from option').allTextContents(), ['All categories','Outdoors','Study spaces'])
    if (process.env.SHOT_PLACES) await p.screenshot({path:process.env.SHOT_PLACES})
    for (const [search, options, found] of [['LIB',[library],'1 place'], ['study',[library],'1 place'], ['level 1',[library],'1 place'],
      ['outdoor',[gate,terrace],'2 places'], ['zzz',['No matches'],'No places match. Try another word or category.']]) {
      await p.fill('#search-from',search)
      assert.deepEqual(await state(), [options,found], search)
    }
    assert.equal(await p.textContent('#about-from'), '')
    assert.equal(await p.textContent('#about-to'), 'Study spaces · Level 1')
    // Nothing is chosen while nothing matches, and the last choice comes back.
    await p.tap('#find')
    assert.match(await p.innerText('#error'),/Choose a start/)
    await p.fill('#search-from','')
    assert.deepEqual(await state(), [[gate,library,terrace], '3 places'])
    assert.equal(await p.inputValue('#from'),'gate')
    assert.equal(await p.getAttribute('#found-from','role'),'status')
    await p.selectOption('#category-from','study')
    assert.deepEqual(await state(), [[library],'1 place'])
    assert.equal(await p.locator('#to option').count(),3,'the other list is not narrowed')
    await p.selectOption('#category-from','')
    assert.deepEqual(await state(), [[gate,library,terrace], '3 places'])
    // Swapping while a search matches nothing keeps both places.
    await p.selectOption('#from','gate')
    await p.selectOption('#to','library')
    await p.fill('#search-to','zzz')
    await p.tap('#swap')
    assert.deepEqual([await p.inputValue('#from'), await p.inputValue('#to')], ['library','gate'])
    assert.deepEqual([await p.textContent('#about-from'), await p.textContent('#about-to')], ['Study spaces · Level 1','Outdoors'])
    await p.selectOption('#from','terrace')
    assert.equal(await p.textContent('#about-from'),'Outdoors')
    await p.selectOption('#from','library')
    assert.deepEqual([await p.inputValue('#search-to'), await p.textContent('#found-to')], ['',''])
    await p.tap('#find')
    await p.waitForSelector('#start')
    assert(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors,[])
    await p.close()
  }
})

test('the place chosen follows what is typed, stays when a filter is cleared, and survives a refresh', async t => {
  const place = (id,title,category,floor=null) => ({id,title,kind:'point_of_interest',category:{slug:category,title:category},floor,lat:null,lng:null})
  const all = [place('gate','Garden Gate','Outdoors'), place('shop','Campus Shop','Cafes'), place('cafe','Old Cafe','Cafes'),
    place('desk1','Desk 1','Help','Level 3'), place('desk','Desk','Help','Level 1')]
  let places = all, release
  const held = new Promise(resolve => { release = resolve })
  const server = testServer(()=>'Library')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const p = await browser.newPage({viewport:{width:360,height:760},hasTouch:true})
  p.setDefaultTimeout(3000)
  await p.route('**/places',route => route.fulfill({json:{version:1,status:'ok',places}}))
  await p.route('**/route?*',async route => { await held; await route.continue().catch(()=>{}) })
  await p.goto('http://127.0.0.1:'+server.address().port)
  await p.waitForSelector('#find:enabled')
  const chosen = async () => [await p.inputValue('#from'), await p.inputValue('#to')]
  const type = async text => { await p.fill('#search-from',''); await p.locator('#search-from').pressSequentially(text) }
  await type('cafe')
  assert.deepEqual(await p.locator('#from option').evaluateAll(o => o.map(e => e.value)), ['cafe','shop'])
  assert.equal((await chosen())[0], 'cafe')
  await type('level 1')
  assert.equal((await chosen())[0], 'desk')
  await p.fill('#search-from','')
  assert.equal((await chosen())[0], 'desk', 'the place shown stays when the search is cleared')
  await p.selectOption('#category-from','Help')
  assert.equal((await chosen())[0], 'desk')
  await p.selectOption('#category-from','')
  assert.equal((await chosen())[0], 'desk')
  // Typing drops a route still on its way.
  const asked = p.waitForRequest('**/route?*')
  await p.tap('#find')
  await asked
  await p.locator('#search-to').pressSequentially('o')
  release()
  await p.waitForTimeout(200)
  assert(await p.isVisible('#plan') && !await p.isVisible('#error'))
  assert(await p.isEnabled('#find'))
  // The start is gone from the campus, and the destination is the first place left.
  await p.fill('#search-to','')
  await p.selectOption('#from','desk')
  await p.selectOption('#to','gate')
  places = all.filter(q => q.id !== 'desk')
  await p.tap('#reload')
  await p.waitForFunction(() => ![...document.querySelector('#from').options].some(o => o.value === 'desk'))
  assert.deepEqual(await chosen(), ['shop','gate'])
  assert.equal(await p.textContent('#about-from'), 'Cafes')
})

test('a scanned code sets the start the same way offline and from a server', async t => {
  const server = testServer(()=>'Library')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const local = 'http://127.0.0.1:'+server.address().port
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  for (const site of ['https://walk.test',local]) {
    const p = await browser.newPage({viewport:{width:320,height:640},hasTouch:true})
    p.setDefaultTimeout(3000)
    const asked = []
    p.on('request',r => asked.push(r.url()))
    let listed = true, failure
    if (site !== local) await p.route('**/*',route => {
      const {pathname} = new URL(route.request().url())
      return route.fulfill({path:'www'+(pathname === '/' ? '/index.html' : pathname)})
    })
    else await p.route('**/anchors',route =>
      failure ? route.fulfill({status:503,json:failure}) : listed ? route.continue() : route.abort())
    // A browser has no scanner, so the button is not offered.
    await p.goto(site)
    await p.waitForSelector('#find:enabled')
    assert(!await p.isVisible('#scan'))
    await p.addInitScript(() => {
      window.Capacitor = {Plugins:{CapacitorBarcodeScanner:{scanBarcode:async options => {
        window.options = options
        if (window.next.code) throw Object.assign(Error('native'),{code:window.next.code})
        return {ScanResult:window.next}
      }}}}
    })
    await p.reload()
    await p.waitForSelector('#find:enabled')
    const campus = site === local ? local : 'https://example.invalid'
    const scan = async next => {
      await p.evaluate(value => { window.next = value },next)
      await p.tap('#scan')
      await p.waitForFunction(() => !/Checking/.test(document.querySelector('#scanned').textContent))
      return p.textContent('#scanned')
    }
    const start = () => p.inputValue('#from')
    assert.equal(await p.getAttribute('#scanned','role'),'status')
    await p.selectOption('#to','terrace')
    // A search and a category that hide the place do not stop the scan.
    await p.fill('#search-from','terrace')
    await p.selectOption('#category-from','outdoors')
    assert.equal(await scan(campus+'/campus/at/READ2345'),'Start set to Library.')
    assert.equal(await start(),'library')
    assert.equal(await p.textContent('#about-from'),'Study spaces · Level 1')
    assert.equal(await p.inputValue('#search-from')+await p.inputValue('#category-from')+await p.textContent('#found-from'),'')
    assert.equal(await p.inputValue('#to'),'terrace')
    // The native method on iPhone refuses a call that leaves one of these out.
    const {hint,cameraDirection,scanOrientation,scanButton,scanText,scanInstructions,...labels} = await p.evaluate(() => window.options)
    assert.deepEqual([hint,cameraDirection,scanOrientation,scanButton,scanText],[0,1,3,false,' '])
    assert.match(scanInstructions,/camera/)
    assert.deepEqual(Object.keys(labels).sort(),['cancelButtonAccessibilityLabel','torchButtonOffAccessibilityLabel','torchButtonOnAccessibilityLabel'])
    const box = await p.locator('#scan').boundingBox()
    assert(box.height >= 44 && box.x + box.width <= 320)
    for (const [next,words] of [['https://elsewhere.example/campus/at/gate2345',/not from this campus/],['plain text',/not from this campus/],
      [campus+'/campus/at/cafe2345',/not in use/],[{code:'OS-PLUG-BARC-0007'},/camera is not available.*list/],
      [{code:'OS-PLUG-BARC-0004'},/could not be scanned/],[{code:'OS-PLUG-BARC-0006'},/^$/]]) {
      assert.match(await scan(next),words)
      assert.equal(await p.locator('#scanned.failed').count(),words.test('') ? 0 : 1)
      assert.equal(await start(),'library')
    }
    if (site === local) {
      listed = false
      assert.match(await scan(campus+'/campus/at/gate2345'),/Cannot reach/)
      assert.equal(await start(),'library')
      failure = {version:1,status:'failed',reason:'unavailable',message:'Codes are off.',directory_url:'/campus/directory'}
      assert.match(await scan(campus+'/campus/at/gate2345'),/^Codes are off\.Open the campus directory$/)
      assert.equal(await p.locator('#scanned a').evaluate(a => a.href),local+'/campus/directory')
      failure = null
      listed = true
    }
    // The start can still be changed, which clears the message, and the walk still works.
    assert.equal(await scan(campus+'/campus/at/gate2345'),'Start set to Garden Gate.')
    await p.selectOption('#from','library')
    assert.equal(await p.textContent('#scanned'),'')
    await p.selectOption('#to','gate')
    assert.match(await scan(campus+'/campus/at/gate2345'),/also your destination/)
    await p.selectOption('#to','library')
    await p.tap('#find')
    await p.waitForSelector('#start')
    assert.match(await p.innerText('#title'),/Garden Gate → Library/)
    assert(!asked.some(url => /(gate|read|cafe)2345/i.test(url)),'no request names a code')
    if (site === local) assert(asked.some(url => url.endsWith('/anchors')))
    await p.close()
  }
})

test('a scan gives way to what the visitor does meanwhile, and names a place that is not listed', async t => {
  const server = testServer(()=>'Library')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const site = 'http://127.0.0.1:'+server.address().port
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const p = await browser.newPage({viewport:{width:360,height:760},hasTouch:true})
  p.setDefaultTimeout(3000)
  let release, hold = true
  let held = new Promise(resolve => { release = resolve })
  await p.route('**/anchors',async route => {
    if (hold) await held
    await route.fulfill({json:{version:1,status:'ok',anchors:[{code:'read2345',place:'library'},{code:'gone2345',place:'gone'}]}}).catch(()=>{})
  })
  await p.addInitScript(() => {
    window.calls = 0
    window.Capacitor = {Plugins:{CapacitorBarcodeScanner:{scanBarcode:() => {
      window.calls++
      return new Promise(resolve => { window.finish = code => resolve({ScanResult:location.origin+'/campus/at/'+code}) })
    }}}}
  })
  await p.goto(site)
  await p.waitForSelector('#find:enabled')
  // A second tap while the scanner is open does not open it again.
  await p.tap('#scan')
  await p.tap('#scan')
  assert.equal(await p.evaluate(() => window.calls),1)
  const asked = p.waitForRequest('**/anchors')
  await p.evaluate(() => window.finish('read2345'))
  await asked
  assert.match(await p.textContent('#scanned'),/Checking/)
  // The visitor chooses a start before the list of codes arrives.
  await p.selectOption('#from','terrace')
  assert.equal(await p.textContent('#scanned'),'')
  release()
  await p.waitForTimeout(200)
  assert.deepEqual([await p.inputValue('#from'),await p.textContent('#scanned')],['terrace',''])
  // Changes to anything else leave the scan alone, as does a search still being typed when the scanner opens.
  held = new Promise(resolve => { release = resolve })
  await p.locator('#search-to').pressSequentially('lib')
  await p.evaluate(() => document.querySelector('#scan').click())
  assert.equal(await p.evaluate(() => document.activeElement.id),'scan')
  const again = p.waitForRequest('**/anchors')
  await p.evaluate(() => window.finish('read2345'))
  await again
  await p.tap('#free')
  await p.fill('#search-to','gate')
  await p.selectOption('#category-to','outdoors')
  assert.match(await p.textContent('#scanned'),/Checking/)
  hold = false
  release()
  await p.waitForFunction(() => /^Start set to Library/.test(document.querySelector('#scanned').textContent))
  assert.deepEqual([await p.inputValue('#from'),await p.inputValue('#to'),await p.isChecked('#free')],['library','gate',true])
  await p.selectOption('#from','terrace')
  await p.tap('#scan')
  assert.equal(await p.evaluate(() => window.calls),3)
  await p.evaluate(() => window.finish('gone2345'))
  await p.waitForFunction(() => /not in your list/.test(document.querySelector('#scanned.failed')?.textContent))
  assert.equal(await p.inputValue('#from'),'terrace')
})

test('search, refresh, retry and walk using real HTTP', async t => {
  let title = 'Library'
  const server = testServer(()=>{
    if (!title) throw Error('unavailable')
    return title
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const page = await browser.newPage({viewport:{width:360,height:760},hasTouch:true})
  page.setDefaultTimeout(4000)
  await page.goto('http://127.0.0.1:'+server.address().port)
  const tap = s=>page.tap('#'+s)
  const visible = s=>page.waitForSelector('#'+s)
  await page.waitForSelector('#find:enabled')
  title = 'Elm Library'
  await tap('reload')
  await page.waitForSelector('#find:enabled')
  await page.fill('#search-from','gate')
  await page.fill('#search-to','ELM')
  assert.equal(await page.locator('#to option').count(),1)
  assert.equal(await page.inputValue('#to'),'library')
  await tap('find')
  await visible('start')
  assert.match(await page.innerText('#title'),/Elm Library/)
  assert.match(await page.innerText('#stats'),/180 m/)
  await tap('edit')
  await tap('free')
  title = ''
  await tap('find')
  await visible('error')
  assert.match(await page.innerText('#find'),/Try again/)
  title = 'Elm Library'
  await tap('find')
  await visible('start')
  assert.match(await page.innerText('#warnings'),/east ramp/)
  await tap('start')
  await tap('next')
  await tap('back')
  await tap('edit')
  title = ''
  await tap('reload')
  await visible('error')
  assert(await page.isDisabled('#find'))
  title = 'Library'
  await tap('reload')
  await page.waitForSelector('#find:enabled')
  assert(!await page.isVisible('#error'))

  // A failure that names the campus directory links to it. The next one, which names none, does not.
  let directory_url = '/campus/directory'
  await page.route(url => url.pathname.endsWith('/route'),route => route.fulfill({status:404,
    json:{version:1,status:'failed',reason:'no_route',message:'No path.',directory_url}}))
  await tap('find')
  await visible('error')
  assert.match(await page.innerText('#error'),/^No path\.\s+Open the campus directory$/)
  assert.equal(await page.locator('#error a').evaluate(a => a.href),new URL(directory_url,page.url()).href)
  directory_url = null
  await tap('find')
  await page.waitForFunction(() => document.querySelector('#error').textContent === 'No path.')
})

test('waits, a refresh and a swap are said, and the focus stays on the button that was tapped', async t => {
  const server = testServer(()=>'Library')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const p = await browser.newPage({viewport:{width:320,height:640},hasTouch:true})
  p.setDefaultTimeout(3000)
  const errors = []
  p.on('pageerror',e => errors.push(e.message))
  let release, held = null, failing = false
  const hold = () => { held = new Promise(resolve => { release = resolve }) }
  const counts = {places:0,route:0}
  for (const name of ['places','route']) await p.route(url => url.pathname.endsWith('/'+name),async route => {
    counts[name]++
    await held
    await (failing ? route.abort() : route.continue()).catch(()=>{})
  })
  const said = id => p.textContent('#'+id), focused = () => p.evaluate(() => document.activeElement.id)
  const says = (id,words) => p.waitForFunction(([id,words]) => document.querySelector('#'+id).textContent === words,[id,words])
  await p.goto('http://127.0.0.1:'+server.address().port)
  await says('loaded','3 places loaded.')
  for (const id of ['loaded','finding','swapped']) assert.equal(await p.getAttribute('#'+id,'role'),'status')

  hold()
  await p.tap('#reload')
  await says('loaded','Loading places…')
  await p.tap('#reload')
  release()
  await says('loaded','3 places loaded.')
  assert.equal(counts.places,2,'a second tap asks for nothing')
  assert.equal(await focused(),'reload')

  const swap = () => p.locator('#swap').evaluate(e => e.getBoundingClientRect().top + scrollY)
  const top = await swap()
  await p.tap('#swap')
  assert.equal(await said('swapped'),'Swapped. Start: Library. Destination: Garden Gate.')
  assert.equal(await swap(),top,'the button stays under the finger')
  assert(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
  await p.selectOption('#from','gate')
  assert.equal(await said('swapped'),'')
  await p.selectOption('#to','library')

  // A request that fails, tapped twice.
  hold()
  failing = true
  await p.tap('#find')
  await says('finding','Finding directions…')
  await p.tap('#find')
  release()
  await p.waitForSelector('#error')
  assert.equal(counts.route,1,'a second tap asks for nothing')
  assert.deepEqual([await said('finding'),await focused()],['','find'])
  failing = false

  // Typing drops the request and its message.
  hold()
  await p.tap('#find')
  await says('finding','Finding directions…')
  await p.locator('#search-to').pressSequentially('lib')
  assert.equal(await said('finding'),'')
  release()

  // Submitted without leaving the search field, as a script or a screen reader can.
  held = null
  assert.equal(await focused(),'search-to')
  await p.evaluate(() => document.querySelector('form').requestSubmit())
  await p.waitForSelector('#start')
  assert.match(await p.innerText('#title'),/Garden Gate → Library/)
  assert.equal(await p.locator('#map .map-route').count(),1)
  assert(await p.locator('#error').evaluate(e => e.hidden))
  assert.equal(await said('finding'),'')
  assert.deepEqual(errors,[])
})

test('the text follows the size the visitor chose', async t => {
  const css = await readFile('www/style.css','utf8')
  // Chrome does not know the text style, so its use on an iPhone is only read here.
  assert.match(css,/@supports\(font:-apple-system-body\)\{@media\(pointer:coarse\)\{:root\{font:-apple-system-body;/)
  const browser = await chromium.launch({channel:'chrome'})
  t.after(() => browser.close())
  const p = await browser.newPage({viewport:{width:320,height:640},hasTouch:true})
  p.setDefaultTimeout(3000)
  await p.route('https://walk.test/**',route => {
    const {pathname} = new URL(route.request().url())
    return route.fulfill({path:'www'+(pathname === '/' ? '/index.html' : pathname)})
  })
  await p.goto('https://walk.test/')
  // The size of every element with words of its own. The map's names and the swap symbol keep theirs.
  const sizes = size => p.evaluate(size => {
    document.documentElement.style.fontSize = size
    const fits = document.documentElement.scrollWidth <= innerWidth
    const found = [...document.querySelectorAll('main *')].filter(e => !e.closest('svg, #swap, option') && e.getClientRects().length &&
      (e.matches('input[type=search]') || [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || e.matches('select')))
      .map(e => [e.id || e.className || e.tagName, /^H[12]$/.test(e.tagName), parseFloat(getComputedStyle(e).fontSize)])
    document.documentElement.style.fontSize = ''
    return {fits,found}
  },size)
  const check = async (view, expected) => {
    const [usual, doubled, small] = [await sizes(''), await sizes('34px'), await sizes('12px')]
    assert(usual.fits && doubled.fits, view+' scrolls sideways')
    for (const [id,size] of Object.entries(expected)) assert.equal(usual.found.find(([name]) => name === id)?.[2],size,view+' '+id)
    usual.found.forEach(([name,heading,size],i) => {
      const now = doubled.found[i][2]
      if (heading) assert(now > size && now < 2*size, view+' '+name+' '+now)
      else assert(Math.abs(now - 2*size) < 0.1, view+' '+name+' '+size+' '+now)
    })
    for (const [name,,size] of small.found) if (/^(search|category|from$|to$)/.test(name)) assert(size >= 16, name+' '+size)
  }
  await check('the plan',{campus:12,from:17,'search-from':16,'category-from':16,'about-from':14,find:17,hint:14})
  // Without a server, the arrow of this button is the page's own.
  await p.getByRole('button',{name:'Show directions',exact:true}).tap()
  await p.waitForSelector('#start')
  await check('the overview',{edit:17,title:34,stats:17,key:12,start:17,'zoom-in':17})
  await p.tap('#start')
  await check('a step',{position:12,H2:32,length:17,back:17,next:17})
})

test('names hold no arrow, and the focus follows the walk', async t => {
  const server = testServer(()=>'Library')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const p = await browser.newPage({viewport:{width:360,height:760},hasTouch:true})
  p.setDefaultTimeout(3000)
  let failing = true
  await p.route('**/route?*',route => failing ? route.abort() : route.continue())
  await p.goto('http://127.0.0.1:'+server.address().port)
  await p.waitForSelector('#find:enabled')
  const button = name => p.getByRole('button',{name,exact:true})
  const focused = () => p.evaluate(() => document.activeElement.id || document.activeElement.tagName)
  await button('Show directions').tap()
  await button('Try again').tap()
  await p.waitForFunction(() => !document.querySelector('#error').hidden)
  failing = false
  await button('Try again').tap()
  await p.waitForSelector('#start')
  assert.equal(await p.getByRole('heading',{name:'Garden Gate to Library',exact:true}).innerText(),'Garden Gate → Library')
  assert.equal(await focused(),'title')
  // The focus is on the step after each button, so a screen reader reads the new one.
  await button('Start walk').tap()
  assert.equal(await focused(),'ARTICLE')
  await button('Next').tap()
  assert.deepEqual([await focused(),(await p.innerText('#position')).toLowerCase()],['ARTICLE','step 2 of 4'])
  await button('Back').tap()
  assert.deepEqual([await focused(),(await p.innerText('#position')).toLowerCase()],['ARTICLE','step 1 of 4'])
  await button('Back').tap()
  assert.equal(await focused(),'title')
  await button('Start walk').tap()
  for (let i=0;i<3;i++) await button('Next').tap()
  await button('Finish').tap()
  assert.equal(await focused(),'from')
  await button('Show directions').tap()
  await button('Change route').tap()
  assert.equal(await focused(),'from')
})
