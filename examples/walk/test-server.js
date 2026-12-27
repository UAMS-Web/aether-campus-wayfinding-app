import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {campus, sampleRequest} from './src/campus.js'

const prefix = '/!/aether-campus-wayfinding/'
const assets = new Map(Object.entries({
  '/':'text/html','/app.js':'text/javascript','/campus.js':'text/javascript',
  '/engine.js':'text/javascript','/map.js':'text/javascript','/campus-map.js':'text/javascript','/linden.js':'text/javascript','/style.css':'text/css','/campus.svg':'image/svg+xml'
}))

// Only serve the bundled files and fictional version 1 responses.
export function testServer(getName = () => readFile(new URL('./library.txt',import.meta.url),'utf8')) {
  return createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    if (['capacitor://localhost','https://localhost'].includes(req.headers.origin))
      res.setHeader('Access-Control-Allow-Origin',req.headers.origin)
    if (!['127.0.0.1','localhost'].includes(req.headers.host?.split(':')[0]) || req.method !== 'GET')
      return res.writeHead(403).end()
    try {
      const url = new URL(req.url,'http://127.0.0.1')
      const path = url.pathname
      if (assets.has(path)) {
        let file = await readFile(new URL('./www'+(path==='/'?'/index.html':path),import.meta.url),'utf8')
        if (path === '/' && !file.includes('name="campus-api"')) file = file.replace("connect-src 'none'","connect-src 'self'")
          .replace('</head>', '<meta name="campus-api" content="http://'+req.headers.host+prefix+'"></head>')
        return res.writeHead(200,{'Content-Type':assets.get(path)+'; charset=utf-8'}).end(file)
      }
      const send = (status,data) => res.writeHead(status,{'Content-Type':'application/json'})
        .end(JSON.stringify({version:1,...data}))
      const title = (await getName()).trim()
      const rename = p => p.id === 'library' ? title : p.title
      if (path === prefix+'places') return send(200,{status:'ok',places:campus.places.map(p=>({...p,title:rename(p)}))})
      if (path === prefix+'anchors') return send(200,{status:'ok',anchors:campus.anchors})
      if (path !== prefix+'route') return res.writeHead(404).end()
      const [from,to] = ['from','to'].map(k=>url.searchParams.get(k))
      if (![from,to].every(id=>campus.places.some(p=>p.id===id)))
        return send(422,{status:'failed',reason:'unknown_place',message:'Refresh places and select another stop.',directory_url:null})
      if (from===to) return send(422,{status:'failed',reason:'same_place',message:'Choose two different places.',directory_url:null})
      const reply = await sampleRequest(url)
      const body = await reply.json()
      if (body.route) {
        for (const end of [body.route.from,body.route.to]) end.title = rename(end)
        for (const step of body.route.steps) step.instruction = step.instruction.replace('Library',()=>title)
      }
      send(reply.status,body)
    } catch {
      res.writeHead(503).end()
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = testServer()
  server.listen(Number(process.env.PORT || 4177),'127.0.0.1',()=>{
    console.log('Aether Walk http://127.0.0.1:'+server.address().port)
  })
}
