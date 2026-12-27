import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const prefix='/!/aether-campus-wayfinding/'
const site='http://127.0.0.1:4192'
const web='http://127.0.0.1:4191'
const assets={'/':'text/html','/app.js':'text/javascript','/campus.js':'text/javascript','/engine.js':'text/javascript','/map.js':'text/javascript','/campus-map.js':'text/javascript','/linden.js':'text/javascript','/style.css':'text/css','/campus.svg':'image/svg+xml'}
const bindings=[['browser','127.0.0.1',4191,'127.0.0.1',web]]
if(process.argv.includes('--phones'))bindings.push(['android','127.0.0.1',4188,'127.0.0.1','https://localhost'],['ios',process.env.LINDEN_IP,4189,process.env.LINDEN_HOST?.toLowerCase(),'capacitor://localhost'])
for(const [device,ip,port,host,origin] of bindings) {
 if (!ip || !host) throw Error('Set LINDEN_IP and LINDEN_HOST')
 createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const refuse=(s=403)=>res.writeHead(s).end()
  if(req.headers.host?.toLowerCase()!==host+':'+port || (device==='ios' && !req.socket.remoteAddress.startsWith(ip.slice(0,ip.lastIndexOf('.')+1))))return refuse()
  if(req.headers.origin && req.headers.origin!==origin)return refuse()
  try {
   const {pathname,searchParams}=new URL(req.url,web)
   if(device==='browser' && Object.hasOwn(assets,pathname) && req.method==='GET'){
    const data=await readFile('work/examples/walk/www'+(pathname==='/'?'/index.html':pathname))
    return res.writeHead(200,{'Content-Type':assets[pathname]+'; charset=utf-8'}).end(data)
   }
   if(![prefix+'places',prefix+'route'].includes(pathname))return refuse(404)
   res.setHeader('Access-Control-Allow-Origin',origin)
   if(req.method==='OPTIONS')return res.writeHead(204,{'Access-Control-Allow-Methods':'GET','Access-Control-Allow-Private-Network':'true'}).end()
   if(req.method!=='GET')return refuse()
   const url=new URL(pathname,site)
   for(const [k,v] of searchParams) {
    if(!['from','to','step_free'].includes(k)|| !/^[a-z0-9_-]{1,50}$/i.test(v))return refuse(400)
    url.searchParams.set(k,v)
   }
   const reply=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7500)})
   const data=await reply.json()
   if(data.version!==1)return refuse(502)
   console.log(new Date().toISOString(),device,pathname,reply.status,data.route?.distance??data.reason??data.places?.length,req.headers.origin||'-')
   if(reply.headers.has('retry-after'))res.setHeader('Retry-After',reply.headers.get('retry-after'))
   res.writeHead(reply.status,{'Content-Type':'application/json'}).end(JSON.stringify(data))
  } catch {refuse(503)}
 }).listen(port,ip,()=>console.log(device,'ready',port))
}
