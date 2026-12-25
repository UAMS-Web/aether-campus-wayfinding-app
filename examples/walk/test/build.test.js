import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'

test('a server build may reach the server and the app itself',() => {
  const env = {...process.env, AETHER_SERVER:'https://campus.test/api/'}
  execFileSync(process.execPath,['build.js'],{env})
  assert.match(readFileSync('www/index.html','utf8'),/connect-src 'self' https:\/\/campus\.test;/)
  assert.match(readFileSync('www/config.js','utf8'),/"server":"https:\/\/campus\.test\/api"/)
})
