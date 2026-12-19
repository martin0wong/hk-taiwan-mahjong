import test from 'node:test'
import assert from 'node:assert/strict'
import { deal } from '../lib/game.js'
import { command } from '../lib/rooms.js'
import { emptyLedger } from '../lib/score.js'
import { read, save } from '../lib/store.js'
import { tableCues } from '../public/sounds.js'

const sets = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27]

async function table(t,wall,prepare = () => {}) {
  t.mock.timers.enable({apis:['Date'],now:10000})
  const host = await command({action:'create',name:'East'})
  const {code} = host
  const tokens = [host.token]
  for (const name of ['South','West','North']) {
    tokens.push((await command({action:'join',code,name})).token)
  }
  const raw = await read(code)
  const room = JSON.parse(raw)
  room.ledger = emptyLedger()
  const game = room.game = deal(3,5,{wall:Array(80).fill(4)})
  game.wall = wall
  const p = game.players
  p[0].hand = [...sets,31]
  p[0].ding = true
  p[0].oneShotUntil = 1
  p[1].hand = [6]
  p[2].hand = [7]
  p[3].hand = [33]
  prepare(p)
  assert.ok(await save(code,raw,room))
  const send = (seat,action='read',move=0,index=0) =>
    command({code,token:tokens[seat],action,number:game.number,move,index})
  const opponent = await send(3,'discard')
  assert.equal(opponent.game.turn,0)
  assert.equal(opponent.game.autoDiscard,false)
  assert.equal(opponent.pollAfter,undefined)
  return {send,draw:await send(0)}
}

test('any seated poll advances a forced Ding draw once, even when the tile is a duplicate', async t => {
  const {send,draw} = await table(t,[27,13])
  assert.equal(draw.game.autoDiscard,true)
  assert.deepEqual(draw.game.dingWaits,[31])
  assert.deepEqual(tableCues(undefined,draw.game,0),[])
  assert.equal(draw.game.players[0].hand.at(-1),27)
  assert.equal(draw.pollAfter,800)
  t.mock.timers.tick(draw.pollAfter-1)
  assert.equal((await send(2)).version,draw.version)
  t.mock.timers.tick(1)
  const replies = await Promise.all([send(1),send(2),send(3)])
  for (const state of replies) {
    assert.equal(state.version,draw.version+1)
    assert.equal(state.game.turn,1)
    assert.deepEqual(state.game.players[0].discards,[27])
  }
  const after = await send(0)
  assert.deepEqual(after.game.players[0].hand,[...sets,31])
  assert.equal(JSON.parse(await read(after.code)).game.players[0].oneShotUntil,undefined)
  assert.equal(after.game.autoDiscard,false)
  assert.deepEqual(after.game.dingWaits,[31])
  assert.equal((await send(0,'discard',draw.game.move,16)).error,'stale')
})

test('Ding leaves a winning draw and a winning flower replacement to the player', async t => {
  for (const wall of [[31],[41,31]]) {
    await t.test(wall.join(','),async t => {
      const {send,draw} = await table(t,wall)
      assert.equal(draw.game.autoDiscard,false)
      assert.deepEqual(draw.game.options,[{type:'win'}])
      assert.deepEqual(draw.game.dingWaits,[31])
      assert.deepEqual(tableCues(undefined,draw.game,0),['turn'])
      t.mock.timers.tick(5000)
      assert.equal((await send(2)).version,draw.version)
      const won = await send(0,'choose',draw.game.move)
      assert.deepEqual(won.game.result,{type:'win',winner:0,from:0})
      assert.ok(won.score.points.lines.some(line=>line.key==='first'))
    })
  }
})

test('a forced discard can be claimed by multiple winners before play advances', async t => {
  const {send,draw} = await table(t,[32,11],p => {
    p[1].hand = [...sets,32]
    p[2].hand = [...sets,32]
  })
  t.mock.timers.tick(draw.pollAfter)
  const {game} = await send(1)
  assert.equal(game.claiming,true)
  assert.equal(game.autoDiscard,false)
  assert.equal(game.options[0].type,'win')
  const first = await send(1,'choose',game.move)
  t.mock.timers.tick(5000)
  assert.equal((await send(0)).version,first.version)
  const both = await send(2,'choose',game.move)
  assert.deepEqual(both.game.result.winners,[1,2])
  assert.equal(both.game.result.from,0)
})

test('Ding pauses for a dangerous flower and the manual discard after hiding it', async t => {
  const {send,draw} = await table(t,[41,12],p => { p[1].flowers = [34,35,36,37,38,39] })
  assert.equal(draw.game.decidingFlower,true)
  assert.equal(draw.game.autoDiscard,false)
  t.mock.timers.tick(5000)
  assert.equal((await send(1)).version,draw.version)
  const hide = draw.game.options.findIndex(o => o.type === 'hide')
  const hidden = await send(0,'choose',draw.game.move,hide)
  assert.equal(hidden.game.dead,true)
  assert.deepEqual(hidden.game.dingWaits,[])
  assert.equal(hidden.game.autoDiscard,false)
  t.mock.timers.tick(5000)
  assert.equal((await send(0)).version,hidden.version)
  const next = await send(0,'discard',hidden.game.move,0)
  assert.equal(next.game.turn,1)
})

test('each consecutive Ding discard gets its own delay through the last tile', async t => {
  const {send,draw} = await table(t,[41,28,29],p => {
    p[1].ding = true
    p[1].hand = [...sets,32]
  })
  assert.deepEqual(draw.game.players[0].flowers,[41])
  t.mock.timers.tick(draw.pollAfter)
  const next = await send(1)
  assert.deepEqual(next.game.players[0].discards,[29])
  assert.equal(next.game.autoDiscard,true)
  assert.equal(next.game.remaining,0)
  assert.equal((await send(2)).version,next.version)
  t.mock.timers.tick(next.pollAfter)
  const end = await send(2)
  assert.deepEqual(end.game.players[1].discards,[28])
  assert.equal(end.game.result.type,'draw')
  assert.equal(end.pollAfter,undefined)
})
