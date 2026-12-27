import {cp, copyFile, readFile, writeFile, rm} from 'node:fs/promises'
import {createServerEngine} from '@aether/wayfinding'

const base = process.env.AETHER_API
if (base) createServerEngine({base})
await rm('www', {recursive:true, force:true})
await cp('src', 'www', {recursive:true})
// Another campus map module can stand in for the bundled one.
if (process.env.AETHER_MAP) await copyFile(process.env.AETHER_MAP, 'www/campus-map.js')
await copyFile(new URL(import.meta.resolve('@aether/wayfinding')), 'www/engine.js')
await copyFile(new URL(import.meta.resolve('@aether/wayfinding/map')), 'www/map.js')
if (base) {
  const url = new URL(base)
  const html = await readFile('www/index.html','utf8')
  const meta = '<meta name="campus-api" content="'+url.href.replaceAll('&','&amp;')+'">'
  await writeFile('www/index.html',html.replace("connect-src 'none'",()=> 'connect-src '+url.origin)
    .replace('</head>',()=>meta+'</head>'))
}

const unused = 1
