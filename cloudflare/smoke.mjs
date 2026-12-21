import assert from 'node:assert/strict'

// Opt-in live check. Never use the production hostname or follow redirects.
const origin = process.argv[2] ?? ''
if (!/^https:\/\/hk-taiwan-mahjong-staging\.[a-z0-9-]+\.workers\.dev\/?$/.test(origin)) {
  throw new Error('Pass the staging Worker HTTPS URL, without a path or query')
}
const send = (path, options) => fetch(new URL(path, origin), {
  ...options, redirect:'error', signal:AbortSignal.timeout(12000),
})
const home = await send('/')
if (!home.ok || !(await home.text()).includes('[Staging]')) {
  throw new Error('Staging homepage is missing. Check the active deployment and Access settings.')
}
const api = await send('/api/room')
assert.equal(api.status, 405)
assert.equal(api.headers.get('allow'), 'POST')

async function post(action, data) {
  const res = await send('/api/room', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ action, ...data }),
  })
  console.log(action, res.status, res.headers.get('cf-ray'), res.headers.get('server-timing'))
  if (!res.headers.get('content-type')?.includes('application/json')) throw new Error('Expected room JSON')
  const result = await res.json()
  if (!res.ok || result.error) throw new Error(action + ' failed: ' + (result.error || res.status))
  return result
}

const seats = []
try {
  for (const name of ['East','South','West','North']) {
    const {code,token} = seats.length
      ? await post('join', {name,code:seats[0].code})
      : await post('create', {name})
    seats.push({code,token})
  }
  const {game} = await post('start', {...seats[0],version:4})
  assert.equal(game.players[1].hand,null)
  if (game.turn !== 0 || game.decidingFlower || game.result) {
    throw new Error('Unusual opening flower decision. Run the check again with a new deal.')
  }
  const {version} = await post('discard', {...seats[0],number:game.number,move:game.move,index:16})
  // Restore each view using only the saved seat, just as a same-tab reload does.
  for (const [seat, credentials] of seats.entries()) {
    const view = await post('read', credentials)
    assert.equal(view.version,version)
    assert.equal(view.seat,seat)
    assert.equal(view.game.players[0].discards.length,1)
    for (const [i, player] of view.game.players.entries()) {
      assert.equal(Array.isArray(player.hand),i === seat)
    }
  }
} finally {
  // Leave the host until last. Attempt every cleanup even on a failed check.
  for (const seat of seats.reverse()) {
    try { await post('leave', seat) }
    catch { console.error('Could not vacate a test seat. The test room will expire.'); process.exitCode = 1 }
  }
}
if (!process.exitCode) console.log('Staging passed. Four private views restored and all test seats vacated.')
