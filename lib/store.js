const ttl = 6 * 60 * 60

export class MissingRoomStorage extends Error {}

async function redis([url, token], ...args) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(5000),
  })
  const { result, error } = await response.json()
  if (!response.ok || error) throw new Error('Room storage unavailable')
  return result
}

const replace = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
`

export function createStore(env, keyPrefix = 'room:') {
  // Never combine a URL and token from different integrations.
  const pairs = [
    [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
    [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
  ]
  const connection = pairs.find(([url, token]) => url && token)
  if (!connection && (env.VERCEL || pairs.some(([url, token]) => url || token))) {
    async function unavailable() {
      throw new MissingRoomStorage('Configure a Redis REST URL and writable token')
    }
    return {read:unavailable, save:unavailable}
  }

  const local = new Map()
  async function read(code) {
    if (connection) return redis(connection, 'GET', keyPrefix + code)
    const entry = local.get(code)
    if (entry?.expires > Date.now()) return entry.value
    return null
  }

  async function save(code, previous, room) {
    const value = JSON.stringify(room)
    if (connection) {
      if (!previous) return redis(connection, 'SET', keyPrefix + code, value, 'NX', 'EX', ttl)
      return redis(connection, 'EVAL', replace, 1, keyPrefix + code, previous, value, ttl)
    }
    const now = Date.now()
    if (!previous) {
      for (const [key, entry] of local) if (entry.expires <= now) local.delete(key)
    }
    if ((local.get(code)?.value ?? null) !== previous) return false
    local.set(code, { value, expires: now + ttl * 1000 })
    return true
  }
  return {read, save}
}

export const {read, save} = createStore(process.env.NODE_TEST_CONTEXT ? {} : process.env)
