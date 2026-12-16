import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore, MissingRoomStorage } from '../lib/store.js'

test('production and partial configurations never fall back to process memory', async () => {
  for (const env of [
    {VERCEL:'1'},
    {KV_REST_API_URL:'https://kv.example'},
    {UPSTASH_REDIS_REST_URL:'https://redis.example', KV_REST_API_TOKEN:'unrelated'},
  ]) {
    const store = createStore(env)
    await assert.rejects(store.read('ABC234'), MissingRoomStorage)
    await assert.rejects(store.save('ABC234',null,{}), MissingRoomStorage)
  }
})

test('both Redis integrations support room creation, reads and atomic updates', async t => {
  const kv = {KV_REST_API_URL:'https://kv.example', KV_REST_API_TOKEN:'kv'}
  const upstash = {UPSTASH_REDIS_REST_URL:'https://redis.example', UPSTASH_REDIS_REST_TOKEN:'redis'}
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({url,auth:options.headers.Authorization,args:JSON.parse(options.body)})
    return Response.json({result:1})
  })
  for (const [env,source] of [
    [kv,'kv'], [upstash,'redis'], [{...kv,...upstash},'redis'],
    [{...kv,UPSTASH_REDIS_REST_URL:'https://other.example'},'kv'],
  ]) {
    const store = createStore({VERCEL:'1', ...env})
    await store.save('ABC234',null,{version:1})
    await store.read('ABC234')
    await store.save('ABC234','{"version":1}',{version:2})
    assert.equal(requests.length,3)
    for (const {url,auth} of requests) {
      assert.equal(url,'https://' + source + '.example')
      assert.equal(auth,'Bearer ' + source)
    }
    assert.deepEqual(requests[0].args,['SET','room:ABC234','{"version":1}','NX','EX',21600])
    assert.deepEqual(requests[1].args,['GET','room:ABC234'])
    assert.equal(requests[2].args[0],'EVAL')
    assert.deepEqual(requests[2].args.slice(2),[1,'room:ABC234','{"version":1}','{"version":2}',21600])
    requests.length = 0
  }
})
