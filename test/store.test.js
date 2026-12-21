import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore, MissingRoomStorage } from '../lib/store.js'

test('incomplete Upstash credentials never fall back to process memory', async () => {
  for (const env of [
    {UPSTASH_REDIS_REST_URL:'https://redis.example'},
    {UPSTASH_REDIS_REST_TOKEN:'redis'},
    {UPSTASH_REDIS_REST_URL:'', UPSTASH_REDIS_REST_TOKEN:''},
  ]) {
    const store = createStore(env)
    await assert.rejects(store.read('ABC234'), MissingRoomStorage)
    await assert.rejects(store.save('ABC234',null,{}), MissingRoomStorage)
  }
})

test('Upstash supports room creation, reads and atomic updates', async t => {
  const upstash = {UPSTASH_REDIS_REST_URL:'https://redis.example', UPSTASH_REDIS_REST_TOKEN:'redis'}
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({url,auth:options.headers.Authorization,args:JSON.parse(options.body)})
    return Response.json({result:1})
  })
  const store = createStore(upstash)
  await store.save('ABC234',null,{version:1})
  await store.read('ABC234')
  await store.save('ABC234','{"version":1}',{version:2})
  assert.equal(requests.length,3)
  for (const {url,auth} of requests) {
    assert.equal(url,upstash.UPSTASH_REDIS_REST_URL)
    assert.equal(auth,'Bearer ' + upstash.UPSTASH_REDIS_REST_TOKEN)
  }
  assert.deepEqual(requests[0].args,['SET','room:ABC234','{"version":1}','NX','EX',21600])
  assert.deepEqual(requests[1].args,['GET','room:ABC234'])
  assert.equal(requests[2].args[0],'EVAL')
  assert.deepEqual(requests[2].args.slice(2),[1,'room:ABC234','{"version":1}','{"version":2}',21600])
})
