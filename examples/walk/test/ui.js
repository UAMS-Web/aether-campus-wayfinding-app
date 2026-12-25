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
      return route.fulfill({contentType:'text/javascript',body:src.replace('Linden College','Sample Park')})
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
  for (const free of [false,true]) {
    if (free) await tap('#free')
    await tap('#find')
    assert.match(await read('#stats'),free ? /240 m.*4 min/ : /180 m.*3 min/)
    assert.match(await read('#warnings'),free ? /east ramp/ : /six steps/)
    assert.match(await read('#ends'),free ? /East doors/ : /South doors/)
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
      await tap('#next')
    }
  }
  await tap('#swap')
  await tap('#find')
  assert.match(await read('#title'),/Library → Garden Gate/)
  await tap('#edit')
  await p.selectOption('#to','library')
  await tap('#find')
  assert.match(await read('#error'),/different/)
  await p.selectOption('#to','terrace')
  await tap('#find')
  assert.match(await read('#error'),/No step-free/)
  await tap('#free')
  await tap('#find')
  assert.match(await read('#error'),/closed/)
  await p.selectOption('#to','gate')
  await tap('#find')
  await p.waitForSelector('#start')
  assert(!await p.isVisible('#error'))
  assert.deepEqual(errors,[])
})
