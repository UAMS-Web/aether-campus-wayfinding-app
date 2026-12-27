import test from 'node:test'
import assert from 'node:assert/strict'
import {exec} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'

const run = promisify(exec)
const engine = new URL('../../../packages/engine/',import.meta.url)
const read = path => readFile(new URL(path,engine),'utf8')

// Run in the empty project, with nothing from this repository but the installed package.
const trip = `
import {createServerEngine, directions} from '@aether/wayfinding'
import {closures, createMap} from '@aether/wayfinding/map'
const end = (id,title,lng) => ({id,title,lat:0,lng,entrance:null,arrival:null})
const route = {from:end('a','Gate',0),to:end('b','Hall',0.001),step_free:true,distance:111,duration:90,notes:[],
  summary:'111 m',geometry:{type:'LineString',coordinates:[[0,0],[0.001,0]]},
  steps:[{instruction:'Walk east.',meters:111,coordinate:0},{instruction:'Arrive at the Hall.',meters:0,coordinate:1}]}
const replies = {places:{places:[{id:'a',title:'Gate'},{id:'b',title:'Hall'}]},route:{route},anchors:{anchors:[{code:'ab23cd45',place:'a'}]}}
const engine = createServerEngine({base:'https://campus.example/x/',request:async url =>
  Response.json({version:1,status:'ok',...replies[url.pathname.split('/').at(-1)]})})
const from = await engine.placeFromCode('https://campus.example/at/ab23cd45')
const to = (await engine.places()).at(-1).id
const guide = directions(await engine.route({from,to,stepFree:true}))
guide.next()
console.log(JSON.stringify({words:guide.step.instruction,finished:guide.finished,closures:closures(route),map:typeof createMap}))
`

test('the packed engine installs from an address into an empty project and plans a route', async t => {
  const folder = await mkdtemp(join(tmpdir(),'aether-wayfinding-'))
  t.after(() => rm(folder,{recursive:true,force:true}))
  const {version} = JSON.parse(await read('package.json'))
  const name = 'aether-wayfinding-'+version+'.tgz'
  const {stdout} = await run('npm pack --json --pack-destination "'+folder+'"',{cwd:engine})
  const [packed] = Object.values(JSON.parse(stdout))   // a list, or from npm 12 an object by package name
  assert.equal(packed.filename.replace(/^@aether\//,'aether-'),name)
  assert.deepEqual(packed.files.map(file => file.path).sort(),['LICENSE','README.md','index.js','map.js','package.json'])

  // A release file is fetched from an address, so this one is too.
  const file = await readFile(join(folder,name))
  const server = createServer((req,res) => req.url === '/v'+version+'/'+name ? res.end(file) : res.writeHead(404).end())
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  t.after(() => server.close())
  const address = 'http://127.0.0.1:'+server.address().port+'/v'+version+'/'+name
  const project = await mkdtemp(join(folder,'project-'))
  await writeFile(join(project,'package.json'),'{"private":true,"type":"module"}')
  await writeFile(join(project,'.npmrc'),/```ini\n([^`]+)```/.exec(await read('README.md'))[1])   // as the README says
  await run('npm install --no-audit --no-fund --no-update-notifier --cache "'+join(folder,'cache')+'" '+address,{cwd:project,env:{...process.env,npm_config_allow_remote:undefined}})
  const lock = JSON.parse(await readFile(join(project,'package-lock.json'),'utf8')).packages
  assert.deepEqual(Object.keys(lock),['','node_modules/@aether/wayfinding'])
  const installed = lock['node_modules/@aether/wayfinding']
  assert.deepEqual([installed.version,installed.resolved,installed.integrity],[version,address,packed.integrity])

  const home = join(project,'node_modules','@aether','wayfinding')
  for (const path of await readdir(home)) assert(!(await readFile(join(home,path),'utf8')).includes('\r'),path+' has Windows line endings: delete it from packages/engine and restore it with git')
  await writeFile(join(project,'trip.js'),trip)
  const result = await run('node trip.js',{cwd:project})
  assert.deepEqual(JSON.parse(result.stdout),{words:'Arrive at the Hall.',finished:true,closures:[],map:'function'})
})

test('the package has the repository license, one version, and links that work once installed', async () => {
  const lines = text => text.replaceAll('\r\n','\n')
  assert.equal(await read('LICENSE'),lines(await read('../../LICENSE')))
  const {version, dependencies, private:unpublished} = JSON.parse(await read('package.json')), readme = await read('README.md')
  assert.equal(dependencies,undefined)
  assert.equal(unpublished,true,'npm must refuse to publish it: releases are GitHub files')
  assert(readme.includes('/releases/download/v'+version+'/aether-wayfinding-'+version+'.tgz\n'),'the install command names this version')
  for (const [,link] of readme.matchAll(/\]\(([^)]+)\)/g)) assert.match(link,/^(https:|#)/)
})
