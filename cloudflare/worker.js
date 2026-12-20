import { command } from '../lib/rooms.js'
import { createStore } from '../lib/store.js'

const maxBody = 4096
const headers = { 'Cache-Control':'private, no-store' }

async function readInput(request) {
  if (!request.body || Number(request.headers.get('content-length')) > maxBody) throw new Error()
  const bytes = new Uint8Array(maxBody)
  let size = 0
  for await (const chunk of request.body) {
    bytes.set(chunk, size) // Reject oversized bodies even without Content-Length.
    size += chunk.byteLength
  }
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes.subarray(0, size)))
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/room') return new Response(null, {status:404})
    if (request.method !== 'POST') {
      return Response.json({}, {status:405, headers:{...headers, Allow:'POST'}})
    }
    let input
    try {
      input = await readInput(request)
    } catch {
      return Response.json({error:'invalid'}, {status:400, headers})
    }

    // A Worker must never start isolated in-memory rooms or use production keys.
    const { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN } = env
    if (!UPSTASH_REDIS_REST_URL?.startsWith('https://') || !UPSTASH_REDIS_REST_TOKEN) {
      return Response.json({error:'storage_unconfigured'}, {status:503, headers})
    }
    const store = createStore({UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN}, 'staging:room:')
    // Per-request REST round trips, including any retries. No commands or keys in logs.
    let storageMs = 0
    let calls = 0
    const timed = fn => async (...args) => {
      const start = Date.now()
      calls++
      try { return await fn(...args) }
      finally { storageMs += Date.now() - start }
    }
    const reply = (data, status) => Response.json(data, {
      status, headers:{...headers, 'Server-Timing':'upstash;dur=' + storageMs},
    })
    try {
      const data = await command(input, {read:timed(store.read), save:timed(store.save)})
      return reply(data, data.error ? 400 : 200)
    } catch (error) {
      console.error({event:'room_error', ray:request.headers.get('cf-ray'), type:error.name, calls, storageMs})
      return reply({error:'busy'}, 503)
    }
  },
}
