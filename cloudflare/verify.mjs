import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import test from 'node:test'
import { Miniflare } from 'miniflare'
import { deal } from '../lib/game.js'

// Exercise the actual cf build in workerd without loading developer secrets.
const output = new URL('./.cloudflare/output/v1/workers/default/', import.meta.url)
const config = JSON.parse(await readFile(new URL('worker.config.json', output), 'utf8'))
const rootPath = fileURLToPath(output)
const mainModule = config.manifest.mainModule
const contents = await readFile(new URL('bundle/' + mainModule, output), 'utf8')
const endpoint = 'https://redis.invalid/'
const bindings = {UPSTASH_REDIS_REST_URL:endpoint, UPSTASH_REDIS_REST_TOKEN:'fake'}

function runWorker(t, secrets, outboundService) {
  const env = Object.fromEntries(Object.entries(secrets).map(([key,value]) => [key,{type:'text',value}]))
  const worker = new Miniflare({cf:false,workers:[{
    config:{
      name:config.name, compatibilityDate:config.compatibilityDate,
      compatibilityFlags:config.compatibilityFlags, env,
      manifest:{mainModule,modulesRoot:resolve(rootPath,'bundle'),modules:{[mainModule]:{type:'esm',contents}}},
      assets:{...config.assets, directory:resolve(rootPath,'assets'), hasUserWorker:true},
    },
    dev:{rootPath, outboundService:{type:'fetcher', handler:outboundService}},
  }]})
  t.after(() => worker.dispose())
  return (path, options) => worker.dispatchFetch('https://staging.invalid' + path, options)
}

test('staging serves the game, validates POST bodies and fails closed without secrets', async t => {
  assert.equal(config.name, 'hk-taiwan-mahjong-staging')
  assert.equal(config.workersDev, true)
  assert.equal(config.previewUrls, false)
  assert.equal(config.domains, undefined)
  assert.deepEqual(Object.keys(config.env).sort(), Object.keys(bindings).sort())
  for (const entry of Object.values(config.env)) assert.equal(entry.type, 'secret')
  const send = runWorker(t, {}, () => assert.fail('unexpected network request'))
  const html = await (await send('/?room=ABC123')).text()
  assert.match(html, /\[Staging\]/)
  assert.match(html, /src="\/app.js"/)
  assert.doesNotMatch(html, /_vercel/)
  assert.equal((await send('/app.js')).status, 200)
  assert.equal((await send('/lib/store.js')).status, 404)
  const wrongMethod = await send('/api/room')
  assert.equal(wrongMethod.status, 405, await wrongMethod.text())
  for (const body of ['{', JSON.stringify({name:'a'.repeat(4096)})]) {
    assert.equal((await send('/api/room', {method:'POST',body})).status, 400)
  }
  const missing = await send('/api/room', {method:'POST',body:'{"action":"create","name":"A"}'})
  assert.equal(missing.status, 503)
  assert.deepEqual(await missing.json(), {error:'storage_unconfigured'})
})

test('four seats can play through Upstash REST without touching live room keys', async t => {
  const rooms = new Map([['room:ABC234', 'production']])
  let fail = false
  const send = runWorker(t, bindings, async request => {
    assert.equal(request.url, endpoint)
    assert.equal(request.headers.get('authorization'), 'Bearer fake')
    if (fail) return Response.json({error:'upstream unavailable'}, {status:500})
    const args = await request.json()
    const [op, key] = [args[0], args[0] === 'EVAL' ? args[3] : args[1]]
    assert.match(key, /^staging:room:[A-Z2-9]{6}$/)
    if (op === 'GET') return Response.json({result:rooms.get(key) ?? null})
    assert.equal(args.at(-1), 21600)
    if (op === 'SET') {
      assert.deepEqual(args.slice(3,5), ['NX','EX'])
      if (rooms.has(key)) return Response.json({result:null})
      rooms.set(key, args[2])
      return Response.json({result:'OK'})
    }
    assert.equal(op, 'EVAL')
    if (rooms.get(key) !== args[4]) return Response.json({result:0})
    rooms.set(key, args[5])
    return Response.json({result:1})
  })
  async function post(input, status = 200) {
    const res = await send('/api/room', {method:'POST',body:JSON.stringify(input)})
    if (res.status === 500) assert.fail(await res.text())
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.match(res.headers.get('server-timing'), /^upstash;dur=\d+$/)
    const data = await res.json()
    assert.equal(res.status, status, data.error)
    return data
  }
  assert.deepEqual(await post({action:'read',code:'ABC234'},400), {error:'missing'})
  const {code,token} = await post({action:'create',name:'東'})
  const host = {code,token}
  const guests = []
  for (const name of ['南','西','北']) guests.push(await post({action:'join',code,name}))
  const started = await post({...host,action:'start',version:4})
  // Eliminate random opening flower decisions and claims from the discard fixture.
  const key = 'staging:room:' + code
  const room = JSON.parse(rooms.get(key))
  const wall = Array.from({length:144}, (_,i) => i < 136 ? i % 34 : i - 102)
  room.game = deal(0,started.game.number,{wall})
  rooms.set(key, JSON.stringify(room))
  const {game} = await post({...host,action:'read'})
  assert.equal(game.players[0].hand.length, 17)
  assert.equal(game.players[1].hand, null)
  const move = {...host,action:'discard',index:16,move:game.move,number:game.number}
  await post(move)
  assert.equal((await post(move,400)).error, 'stale')
  fail = true
  assert.deepEqual(await post({...host,action:'read'},503), {error:'busy'})
  fail = false
  const view = await post({action:'read',code,token:guests[0].token})
  assert.equal(view.game.players[0].discards.length, 1)
  assert.equal(view.game.players[0].hand, null)
  assert.equal(view.game.players[1].hand.length, view.game.players[1].count)
  assert.equal(rooms.get('room:ABC234'), 'production')
  assert.equal(rooms.size, 2)
})
