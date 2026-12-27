import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createServerEngine} from '@aether/wayfinding'

const read = name => readFile(new URL('../../../docs/'+name,import.meta.url),'utf8')
const found = (text,pattern) => [...text.matchAll(pattern)].map(match => match[1]).sort()

test('the contract and its OpenAPI document list the same endpoints and reasons', async () => {
  const [contract,openapi] = await Promise.all(['CONTRACT.md','openapi.yaml'].map(read))
  const paths = found(openapi,/^ {2}\/([^:]+):/gm)
  assert(paths.includes('route'))
  assert.deepEqual(found(contract,/^\| `GET \/!\/aether-campus-wayfinding\/([^`]+)` \|/gm),paths)
  const reasons = found(openapi.split(/^ {10}examples:/m).at(-1),/^ {12}- (\w+)\r?$/gm)
  assert(reasons.includes('rate_limited'))
  assert.deepEqual(found(contract,/^\| `(\w+)` \| \d{3} \|/gm),reasons)
})

test('the engine asks only for endpoints the OpenAPI document lists', async () => {
  const asked = new Set()
  const engine = createServerEngine({base:'https://campus.example/x/',request:async url => {
    asked.add(url.pathname.replace('/x/',''))
    throw Error()
  }})
  for (const ask of [engine.places(),engine.anchors(),engine.route({from:'a',to:'b'})]) await assert.rejects(ask)
  assert.equal(asked.size,3)
  const paths = found(await read('openapi.yaml'),/^ {2}\/([^:]+):/gm)
  for (const path of asked) assert(paths.includes(path),path+' is not in docs/openapi.yaml')
})
