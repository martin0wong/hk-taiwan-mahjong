import test from 'node:test'
import assert from 'node:assert/strict'
import { claims, choices, deal, play, tableView, winning } from '../lib/game.js'
import { server } from '../server.js'

function move(g, seat, action, index) {
  assert.ok(play(g, seat, { action, index, move: g.move, number: g.number }))
}

function inventory(g) {
  const tiles = [...g.wall]
  if (g.last?.rob) tiles.push(g.last.tile)
  if (g.result?.winners) tiles.push(g.result.tile)
  for (const p of g.players) tiles.push(...p.hand, ...p.discards, ...p.flowers, ...p.melds.flatMap(m => m.tiles))
  assert.equal(tiles.length, 144)
  const counts = Array(42).fill(0)
  for (const tile of tiles) counts[tile]++
  assert.deepEqual(counts, [...Array(34).fill(4), ...Array(8).fill(1)])
}

test('five sets and a pair, including ambiguous sequences, open sets and invalid runs', () => {
  assert.ok(winning([0,0,0,1,1,1,2,2,2,3,4,5,6,7,8,30,30]))
  assert.ok(winning([0,0,0,1,2,3,4,4], 3))
  assert.ok(!winning([7,8,9,2,2], 4))
  assert.ok(!winning([27,28,29,2,2], 4))
  assert.ok(!winning([1,1,1,1,1], 4))
  assert.ok(!winning([1,1]))
})

test('random games conserve the tile set until a win or exhausted wall', () => {
  for (let n = 0; n < 30; n++) {
    const g = deal(n % 4, n)
    if (g.dealt === undefined) assert.equal(g.players[g.dealer].hand.length, 17)
    let steps = 0
    while (!g.result) {
      assert.ok(steps++ < 400)
      inventory(g)
      if (g.dealt === undefined) for (const [i, p] of g.players.entries()) {
        assert.equal(p.hand.length + p.melds.length * 3, i === g.turn && !g.votes ? 17 : 16)
      }
      if (g.votes) {
        const i = [0,1,2,3].find(i => choices(g, i).length)
        move(g, i, 'choose', n % 2 ? 0 : choices(g, i).length - 1)
      } else if (choices(g, g.turn).length) {
        move(g, g.turn, 'choose', 0)
      } else {
        move(g, g.turn, 'discard', 0)
      }
    }
    inventory(g)
  }
})

function fixture() {
  const g = deal(0, 1, {wall:Array(80).fill(5)})
  g.players[0].hand = [2]
  g.players[1].hand = [0,1,3,4]
  g.players[2].hand = [2,2]
  g.players[3].hand = [13]
  return g
}

test('a later pung beats a chow and competing chows can be chosen', () => {
  const g = fixture()
  move(g, 0, 'discard', 0)
  assert.equal(claims(g, 1).filter(c => c.type === 'chow').length, 3)
  move(g, 1, 'choose', 1)
  assert.deepEqual(choices(g, 1), [])
  move(g, 2, 'choose', 0)
  assert.equal(g.turn, 2)
  assert.deepEqual(g.players[2].melds[0].tiles, [2,2,2])
  assert.deepEqual(g.players[0].discards, [])
})

test('both wins outrank a pung regardless of click order', () => {
  const g = fixture()
  g.players[1].hand = [0,1,9,10,11,12,13,14,15,16,17,18,19,20,30,30]
  g.players[3].hand = [3,4,9,10,11,12,13,14,15,16,17,18,19,20,31,31]
  move(g, 0, 'discard', 0)
  move(g, 2, 'choose', 0)
  move(g, 3, 'choose', 0)
  assert.ok(!g.result)
  move(g, 1, 'choose', 0)
  assert.deepEqual(g.result, { type: 'win', winner: 1, winners:[1,3], tile:2, from: 0 })
  assert.ok(tableView(g, 3).players[1].hand)
  assert.deepEqual(tableView(g, 3).discardHistory, [{seat:0,tile:2,ding:false,claim:'win'}])
})

test('completed hands preserve called tiles and Ding in order without changing the rivers', () => {
  const g = fixture()
  g.players[0].hand = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27,31,32]
  g.players[1].hand = [32,32,2]
  g.players[2].hand = [0,1,9]
  g.players[3].hand = [9,9,9]
  g.wall = [33]
  move(g, 0, 'ding', 16)
  assert.ok(!('discardHistory' in tableView(g, 1)))
  for (const seat of [1,2,3]) {
    move(g, seat, 'choose', 0)
    assert.ok(!('discardHistory' in tableView(g, 0)))
    move(g, seat, 'discard', 0)
  }
  assert.equal(g.result.type, 'draw')
  assert.deepEqual(g.players.map(p=>p.discards), [[],[],[],[33]])
  assert.deepEqual(g.transfers,[]) // Claiming a discard for a kong pays nothing.
  assert.equal(g.players[0].dingIndex, undefined)
  assert.deepEqual(tableView(g, 2).discardHistory, [
    {seat:0,tile:32,ding:true,claim:'pung'},
    {seat:1,tile:2,ding:false,claim:'chow'},
    {seat:2,tile:9,ding:false,claim:'kong'},
    {seat:3,tile:33,ding:false},
  ])
})

test('the sideways Ding marker follows repeated calls until a discard stays in the river', () => {
  let g = fixture()
  g.players[0].hand = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27,31,23]
  g.players[0].discards = [30]
  g.discardCount = 1
  g.discardHistory = [{seat:0,tile:30,ding:false}]
  g.players[1].hand = [21,22,32]
  g.players[2].hand = [24,24,28]
  g.players[3].hand = [25,25,25,29]
  g.wall = [28,29,24,29,25,26,32,29,30,33,28]
  function check(marker) {
    for (const seat of [0,1,2,3]) {
      const east = tableView(g,seat).players[0]
      assert.equal(east.ding,true)
      assert.equal(east.dingIndex,marker)
    }
  }
  function discardDraw(seat) {
    if (seat === 0) assert.equal(tableView(g,0).autoDiscard,true)
    move(g,seat,'discard',g.players[seat].hand.length-1)
  }

  // South chows the declaration, West pungs the next tile and North
  // kongs the one after that. The earlier North wind must stay upright.
  move(g,0,'ding',16)
  for (const [seat,call] of [[1,'chow'],[2,'pung'],[3,'kong']]) {
    check(1)
    const index = choices(g,seat).findIndex(c => c.type === call)
    move(g,seat,'choose',index)
    check(undefined)
    assert.deepEqual(g.players[0].discards,[30])
    assert.equal(g.players[0].oneShotUntil,undefined)
    g = JSON.parse(JSON.stringify(g))
    for (let i = seat; i < 4; i++) discardDraw(i)
    discardDraw(0)
  }
  check(1)
  for (const seat of [1,2,3,0]) discardDraw(seat)
  assert.equal(g.result.type,'draw')
  check(1)
  assert.deepEqual(g.players[0].discards,[30,26,33])
  assert.equal(g.players[0].dingIndex,undefined)
  const history = tableView(g,2).discardHistory.filter(d => d.seat === 0)
  assert.deepEqual(history.filter(d => d.ding),[{seat:0,tile:23,ding:true,claim:'chow'}])
  assert.equal(history.find(d => d.tile === 26).ding,false)
})

test('a robbed kong leaves the previous discard untouched', () => {
  const g = fixture()
  g.players[0].melds = [{type:'pung',tiles:[2,2,2]}]
  g.players[1].hand = [0,1,9,10,11,12,13,14,15,16,17,18,19,20,30,30]
  g.players[3].discards = [33]
  g.discardHistory = [{seat:3,tile:33,ding:false}]
  g.discardCount = 1
  move(g, 0, 'choose', 0)
  move(g, 1, 'choose', 0)
  assert.ok(g.result.rob)
  assert.deepEqual(tableView(g, 1).discardHistory, [{seat:3,tile:33,ding:false}])
})

test('legacy hands can finish without exposing a partial history', () => {
  const g = fixture()
  delete g.discardHistory
  g.discardCount = 6
  g.wall = []
  g.players[0].hand = [33]
  move(g, 0, 'discard', 0)
  assert.equal(g.result.type, 'draw')
  assert.ok(!('discardHistory' in tableView(g, 0)))
  g.discardHistory = [{seat:0,tile:33,ding:false}]
  assert.ok(!('discardHistory' in tableView(g, 0)))
})

test('concealed kong hides faces and replacements chain from the tail', () => {
  const g = fixture()
  g.players[0].hand = [1,1,1,1,6]
  g.wall = [3,4,5,34,35]
  move(g, 0, 'choose', 0)
  assert.deepEqual(g.players[0].hand, [6,5])
  assert.deepEqual(g.wall, [3,4])
  assert.deepEqual(tableView(g, 2).players[0].melds, [{ type: 'concealed' }])
})

test('passing all claims advances the turn and draws from the front', () => {
  const g = fixture()
  g.wall = [19,20]
  move(g, 0, 'discard', 0)
  for (const i of [2,1]) move(g, i, 'choose', choices(g, i).length - 1)
  assert.equal(g.turn, 1)
  assert.equal(g.players[1].hand.at(-1), 19)
  assert.deepEqual(g.players[0].discards, [2])
  assert.equal(g.votes, null)
})

test('adding a fourth tile to a pung allows a replacement win', () => {
  const g = fixture()
  g.players[0].melds = [{ type: 'pung', tiles: [3,3,3] }]
  g.players[0].hand = [0,1,2,6,7,8,10,11,12,21,22,23,31,3]
  g.wall = [4,31]
  assert.deepEqual(choices(g, 0), [{ type: 'add', tile: 3 }])
  move(g, 0, 'choose', 0)
  assert.equal(g.players[0].melds[0].type, 'kong')
  assert.deepEqual(g.transfers,[]) // Upgrading a pung is not a concealed kong.
  assert.deepEqual(choices(g, 0), [{ type: 'win' }])
  move(g, 0, 'choose', 0)
  assert.deepEqual(g.result, { type:'win', winner:0, from:0 })
})

async function localRoomUrl(t) {
  const s = server().listen(0, '127.0.0.1')
  await new Promise(resolve => s.once('listening', resolve))
  t.after(() => s.close())
  return `http://127.0.0.1:${s.address().port}/api/room`
}

test('the local room API rejects non-POST, malformed and oversized requests', async t => {
  const url = await localRoomUrl(t)
  const get = await fetch(url)
  assert.equal(get.status, 405)
  assert.equal(get.headers.get('allow'), 'POST')
  for (const body of ['{', JSON.stringify({ action: 'create', name: 'Lee', padding: '東'.repeat(1400) })]) {
    const res = await fetch(url, { method: 'POST', body })
    assert.equal(res.status, 400)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await res.json(), { error: 'invalid' })
  }
})

test('four HTTP clients join, play a complete hand, refresh, redeal and leave', async t => {
  const url = await localRoomUrl(t)
  const call = async body => (await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })).json()
  const host = await call({ action: 'create', name: 'Lee' })
  const { code, token } = host
  assert.match(code, /^[A-Z2-9]{6}$/)
  const send = (action, extra = {}) => call({ code, token, action, ...extra })
  assert.ok((await send('start', { version: 1 })).error)
  assert.equal((await send('join', { name: 'lee' })).error, 'duplicate')
  const guests = await Promise.all(['Yu','Chan','Tse','Li'].map(name => call({ action: 'join', name, code })))
  assert.equal(guests.filter(g => g.error === 'full').length, 1)
  const other = guests.find(g => g.token).token
  assert.equal((await call({ code, action: 'read' })).error, 'expired')
  assert.ok((await send('start', { token: other, version: 4 })).error)
  const tokens = [token]
  for (const guest of guests) if (guest.token) tokens[guest.seat] = guest.token
  async function completeDeal(current) {
    // Even the opening deal can present a private flower decision.
    while (true) {
      const {turn,move,number} = current.game
      const view = await send('read',{token:tokens[turn]})
      if (!view.game.decidingFlower) return current
      const index = view.game.options.findIndex(o=>o.type === 'hide' || (o.type === 'reveal' && o.risk === undefined))
      current = await send('choose',{token:tokens[turn],move,number,index})
    }
  }
  const { game } = await completeDeal(await send('start', { version: 4 }))
  assert.equal(game.players[0].hand.length, 17)
  const refreshed = await send('read', { token: other })
  assert.equal(refreshed.game.players[0].hand, null)
  assert.ok(!JSON.stringify(refreshed).includes(token))
  assert.ok(!('wall' in game))
  const input = { number: game.number, move: game.move, index: 0 }
  assert.ok((await send('discard', { ...input, token: other })).error)
  let current = await send('discard', input)
  assert.ok(current.game)
  assert.ok((await send('discard', input)).error)

  let moves = 0
  while (!current.game.result) {
    assert.ok(++moves < 400)
    const { number, move, turn, claiming } = current.game
    let view = await send('read', { token: tokens[turn] })
    if (claiming) {
      for (const token of tokens) {
        view = await send('read', { token })
        if (view.game.options.length) break
      }
      assert.ok(view.game.options.length)
    }
    // Rehydrate every turn just as a refreshed tab would, using only its seat secret.
    assert.equal(view.game.players.filter(p => p.hand).length, 1)
    const action = view.game.options.length ? 'choose' : 'discard'
    current = await send(action, { number, move, token: tokens[view.seat], index: 0 })
    assert.ok(current.game)
    inventoryOfView(current.game, current.seat)
  }
  const next = await send('start', { version: current.version })
  assert.notEqual(next.game.number, game.number)
  assert.equal(next.game.move, 0)
  assert.deepEqual(next.names, current.names)
  const dealt = await completeDeal(next)
  assert.equal(dealt.game.players[next.game.dealer].count, 17)
  assert.equal((await send('discard', input)).error, 'stale')
  assert.ok((await send('leave')).left)
  const lobby = await send('read', { token: other })
  assert.equal(lobby.game, null)
  assert.equal(lobby.host, 1)
})

function inventoryOfView(game, seat) {
  for (const [i, player] of game.players.entries()) {
    if (seat === i || game.result?.winner === i || game.result?.winners?.includes(i)) assert.equal(player.count, player.hand.length)
    else assert.equal(player.hand, null)
  }
}
