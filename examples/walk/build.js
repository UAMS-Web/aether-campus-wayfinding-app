import {cp, copyFile, rm} from 'node:fs/promises'

await rm('www', {recursive:true, force:true})
await cp('src', 'www', {recursive:true})
await copyFile(new URL(import.meta.resolve('@aether/wayfinding')), 'www/engine.js')
