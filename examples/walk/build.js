import {cp, copyFile, readFile, rm, writeFile} from 'node:fs/promises'

await rm('www', {recursive:true, force:true})
await cp('src', 'www', {recursive:true})
await copyFile(new URL(import.meta.resolve('@aether/wayfinding')), 'www/engine.js')

// AETHER_SERVER is the address the `places` and `route` paths hang from.
const server = process.env.AETHER_SERVER?.trim().replace(/\/+$/, '')
if (server) {
  const {protocol, origin} = new URL(server)
  if (!['https:','http:'].includes(protocol)) throw new Error('AETHER_SERVER must be an http or https address')
  const config = {server, name:process.env.AETHER_CAMPUS?.trim() || 'Campus', site:process.env.AETHER_SITE?.trim() || null}
  await writeFile('www/config.js', 'export const config = ' + JSON.stringify(config) + '\n')
  // 'self' too: CapacitorHttp sends each request through an address on the app's own origin.
  const page = await readFile('www/index.html', 'utf8')
  await writeFile('www/index.html', page.replace("connect-src 'none'", "connect-src 'self' " + origin))
}
