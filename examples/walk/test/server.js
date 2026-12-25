// A test server with the fictional campus, for checking a phone build.
import {createServer} from 'node:http'
import {campus, sampleRequest} from '../src/campus.js'

const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? '127.0.0.1'

createServer(async (request, response) => {
  const url = new URL(request.url, campus.endpoint)
  if (!/\/(places|route)$/.test(url.pathname)) return response.writeHead(404).end()
  const answer = await sampleRequest(url)
  console.log(answer.status, url.pathname + url.search)
  response.writeHead(answer.status, {'Content-Type':'application/json', 'Access-Control-Allow-Origin':'*'})
  response.end(await answer.text())
}).listen(port, host, () => console.log('Fictional campus on http://' + host + ':' + port))
