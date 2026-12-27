import test from 'node:test'
import assert from 'node:assert/strict'
import {createServerEngine} from '@aether/wayfinding'
import {androidManifest, androidVersions, iosPlist} from '../native.js'

const base = 'https://campus.example/!/aether-campus-wayfinding/'
const list = [{code:'ab23cd45',place:'gate'},{code:'2e222222',place:'library'}]
function client(reply = {version:1,status:'ok',anchors:list}) {
  const asked = []
  const engine = createServerEngine({base,request:async url => {
    asked.push(String(url))
    if (reply instanceof Error) throw reply
    return Response.json(reply)
  }})
  return {engine,asked}
}

test('a code in use gives its place, without telling the server which code', async () => {
  for (const [value,place] of [['https://campus.example/campus/at/ab23cd45','gate'],['https://CAMPUS.example:443/de/hier/AB23CD45/','gate'],
    ['https://campus.example/campus/at/2e222222?from=poster#top','library']]) {
    const {engine,asked} = client()
    assert.equal(await engine.placeFromCode(value),place,value)
    assert.deepEqual(asked,[base+'anchors'])
  }
})

test('anything but an address on this server is refused without a request', async () => {
  for (const value of ['https://elsewhere.example/campus/at/ab23cd45','http://campus.example/campus/at/ab23cd45',
    'https://campus.example:8443/campus/at/ab23cd45','https://campus.example@elsewhere.example/campus/at/ab23cd45',
    'https://campus.example.elsewhere.example/campus/at/ab23cd45','javascript:ab23cd45','blob:https://campus.example/ab23cd45','https://u:p@campus.example/campus/at/ab23cd45','https://u@campus.example/campus/at/ab23cd45','ab23cd45','/campus/at/ab23cd45','',undefined]) {
    const {engine,asked} = client()
    await assert.rejects(engine.placeFromCode(value),{reason:'foreign_code'},String(value))
    assert.deepEqual(asked,[])
  }
})

test('a code not in use, and a page that is no code, are unknown', async () => {
  for (const path of ['campus/at/zz99zz99','campus/at/ab23cd45/more','campus/at/ab23','campus/ab23cd45x',''])
    await assert.rejects(client().engine.placeFromCode('https://campus.example/'+path),{reason:'unknown_code'},path)
  await assert.rejects(client({version:1,status:'ok',anchors:[]}).engine.placeFromCode('https://campus.example/campus/at/ab23cd45'),{reason:'unknown_code'})
})

test('an unreachable server and an unreadable list say so', async () => {
  const value = 'https://campus.example/campus/at/ab23cd45'
  await assert.rejects(client(Error('offline')).engine.placeFromCode(value),{reason:'unreachable'})
  await assert.rejects(client({version:2,status:'ok',anchors:list}).engine.placeFromCode(value),{reason:'version'})
  for (const anchors of [undefined,{},[null],[{code:'ab23cd45'}],[{code:7,place:'gate'}],[list[0],{code:'AB23CD45',place:'library'}]])
    await assert.rejects(client({version:1,status:'ok',anchors}).engine.placeFromCode(value),{reason:'codes'},JSON.stringify(anchors))
  const stop = new AbortController()
  stop.abort()
  await assert.rejects(client().engine.placeFromCode(value,stop.signal),{name:'AbortError'})
})

test('the phone projects get what the scanner needs, once', () => {
  assert.equal(androidVersions('ext {\n    minSdkVersion = 24\n    compileSdkVersion = 36\n}'),'ext {\n    minSdkVersion = 26\n    compileSdkVersion = 36\n}')
  assert.equal(androidVersions('minSdkVersion = 28'),'minSdkVersion = 28')
  assert.throws(() => androidVersions('ext {}'))
  const optional = androidManifest('<manifest>\n    <application>\n    </application>\n</manifest>\n')
  assert.match(optional,/<\/application>\n    <uses-feature android:name="android.hardware.camera" android:required="false" \/>\n<\/manifest>/)
  assert.equal(androidManifest(optional),optional)
  assert.throws(() => androidManifest(''))
  const plist = '<plist version="1.0">\n<dict>\n\t<key>A</key>\n\t<dict>\n\t</dict>\n</dict>\n</plist>\n'
  const changed = iosPlist(plist)
  assert.match(changed,/<\/dict>\n\t<key>NSCameraUsageDescription<\/key>\n\t<string>[^<]+<\/string>\n<\/dict>\n<\/plist>/)
  assert.equal(iosPlist(changed),changed)
  assert.throws(() => iosPlist('<plist/>'))
})
