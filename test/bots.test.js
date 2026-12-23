import test from 'node:test'
import assert from 'node:assert/strict'
import { botMove, levels } from '../lib/bots.js'
import { deal, play, shuffledWall, tableView } from '../lib/game.js'
import { emptyLedger, score } from '../lib/score.js'
import { command } from '../lib/rooms.js'
import { read, save } from '../lib/store.js'

const sets = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27]
function fixture(hand = [...sets,31,33]) {
  const game = deal(0,7,{wall:Array(130).fill(5)})
  game.players[0].hand = hand
  return game
}

function decision(game, level = 'hard', pulls = [], seat = 0) {
  const view = tableView(game,seat)
  const before = structuredClone(view)
  const action = botMove(view,seat,level,{...emptyLedger(),pulls},game.overrides,()=>0)
  assert.deepEqual(view,before)
  return {number:game.number,move:game.move,...action}
}

test('tiers rank distinct discards with the same progress using only seat-visible tiles', () => {
  const hand = [0,1,2,3,5,6,8,9,10,11,12,16,18,19,21,25,28]
  const game = fixture(hand)
  const picks = () => levels.map(level => hand[decision(game,level).index])
  assert.deepEqual(picks(),[12,9,16])
  game.players[2].hand = [...sets,16]
  game.wall.fill(12)
  assert.deepEqual(picks(),[12,9,16])
})

test('all levels take wins and protect live Ding waits, including special hands', () => {
  const g = fixture([0,3,6,9,12,15,18,21,24,27,28,29,30,31,32,33,2])
  for (const level of levels) {
    const move = decision(g,level)
    assert.equal(move.action,'ding')
    assert.equal(g.players[0].hand[move.index],2)
    const win = fixture([...sets,31,31])
    assert.ok(play(win,0,decision(win,level)))
    assert.equal(win.result.type,'win')
  }
  g.players[0].ding = true
  assert.equal(decision(g).index,16)
})

test('live wait projection uses the active fan table and leaves the hand intact', () => {
  const g = fixture([...sets,31,10])
  const hand = g.players[0].hand
  assert.equal(hand[decision(g).index],10)
  g.overrides = {eyes:9999}
  assert.equal(hand[decision(g).index],31)
  assert.deepEqual(hand,[...sets,31,10])
})

test('a pull changes which opponent to defend against for both a repeat and a reversal', () => {
  const g = fixture()
  // Mirror-image waits and discards. Each opponent has previously thrown
  // a different dragon, so only the pair carrying the pull breaks the tie.
  for (const i of [1,2]) {
    g.players[i].ding = true
    g.players[i].discards = [i === 1 ? 31 : 33]
  }
  for (const rival of [1,2]) {
    for (const [from,to] of [[0,rival],[rival,0]]) {
      const pulls = [{from,to,count:2,amount:21}]
      const move = decision(g,'hard',pulls)
      assert.equal(g.players[0].hand[move.index],g.players[rival].discards[0])
      const previous = {...emptyLedger(),pulls}
      const before = score(previous,g).totals[0]
      const result = {type:'win',winner:rival,from:0}
      const after = score(previous,{...g,result,awards:{}})
      assert.equal(before-after.totals[0],after.points.value + 11)
    }
  }
})

test('bots take a legal flower steal, or hide and keep the flower when revealing loses', () => {
  for (const oneRob of [true,false]) {
    const g = fixture([...sets,31])
    g.oneRob = oneRob
    g.turn = 3
    g.players[3].hand = [32]
    g.players[1].flowers = [34,35,36,37,38,39,40]
    g.wall = [41,10]
    assert.ok(play(g,3,{number:7,move:0,action:'discard',index:0}))
    assert.ok(g.pendingFlower)
    assert.ok(play(g,0,decision(g)))
    if (oneRob) assert.equal(g.result.flower,'oneRob')
    else {
      assert.ok(g.players[0].dead)
      assert.ok(play(g,0,decision(g)))
      assert.ok(g.players[0].hand.includes(41))
    }
  }
})

async function createRoom() {
  const {code,token} = await command({action:'create',name:'Host'})
  const send = (action,extra={}) => command({code,token,action,...extra})
  return {code,send}
}

test('only a host controls bot seats, which cannot log in or inherit a room', async () => {
  const {code,send} = await createRoom()
  const add = {target:1,level:'easy',version:1}
  for (const invalid of [{level:'expert'},{target:4},{target:'2'},{target:0},{version:0}]) {
    assert.ok((await send('bot',{...add,...invalid})).error)
  }
  const added = await send('bot',add)
  assert.deepEqual(added.bots,[null,'easy',null,null])
  assert.equal((await command({action:'read',code})).error,'expired')
  assert.equal((await send('read',{token:null})).error,'expired')
  assert.equal((await send('bot',add)).error,'stale')
  const guest = await command({code,action:'join',name:'Guest'})
  assert.equal(guest.seat,2)
  assert.ok((await send('bot',{target:2,level:'hard',version:3})).error)
  assert.ok((await send('bot',{target:3,level:'hard',version:3,token:guest.token})).error)
  const removed = await send('remove',{target:1,version:3})
  assert.equal(removed.bots[1],null)
  await send('bot',{...add,version:4})
  await send('leave')
  assert.equal((await send('read',{token:guest.token})).host,2)
  await send('leave',{token:guest.token})
  assert.equal((await command({code,action:'join',name:'Next'})).error,'missing')
})

test('racing polls collect bot wins once, wait for a human and preserve pulls on a difficulty change', async t => {
  t.mock.timers.enable({apis:['Date'],now:10000})
  const {code,send} = await createRoom()
  await send('bot',{target:1,level:'easy',version:1})
  const guest = await command({code,action:'join',name:'Guest'})
  await send('bot',{target:3,level:'hard',version:3})
  const raw = await read(code)
  const room = JSON.parse(raw)
  room.ledger = emptyLedger()
  room.game = fixture([2])
  for (const i of [1,2,3]) {
    room.game.players[i].hand = [0,1,9,10,11,12,13,14,15,16,17,18,19,20,26+i,26+i]
  }
  assert.ok(await save(code,raw,room))
  assert.ok((await send('bot',{target:1,level:'medium',version:4})).error)
  const start = await send('discard',{number:7,move:0,index:0})
  assert.ok(start.pollAfter > 0)
  assert.equal((await send('read')).version,start.version)
  t.mock.timers.tick(start.pollAfter)
  assert.equal((await command({code,action:'read'})).error,'expired')
  const replies = await Promise.all([send('read'),send('read',{token:guest.token}),send('read')])
  for (const reply of replies) {
    assert.equal(reply.version,start.version+1)
    assert.equal(reply.game.result,null)
    assert.equal(reply.game.players[1].hand,null)
    assert.equal(reply.pollAfter,start.pollAfter)
  }
  t.mock.timers.tick(5000)
  assert.equal((await send('read')).version,start.version+1)
  const win = await send('choose',{number:7,move:1,index:0,token:guest.token})
  assert.deepEqual(win.game.result.winners,[1,2,3])
  const edited = await send('bot',{target:1,level:'medium',version:win.version})
  assert.equal(edited.bots[1],'medium')
  assert.deepEqual(edited.score,win.score)
  const next = await send('start',{version:edited.version})
  assert.deepEqual(JSON.parse(await read(code)).ledger,win.score.ledger)
  assert.equal(next.game.dealer,1)
})

test('solo play runs a full hand through room commands without taking over a human turn', async t => {
  t.mock.timers.enable({apis:['Date'],now:10000})
  const {send} = await createRoom()
  for (const [i,level] of levels.entries()) await send('bot',{level,target:i+1,version:i+1})
  let state = await send('start',{version:4})
  for (let i = 0; !state.game.result; i++) {
    assert.ok(i < 400)
    const {game,version,pollAfter} = state
    assert.ok(game.players.slice(1).every(p => p.hand === null))
    if (game.claiming ? !game.options.length : game.turn !== 0) {
      assert.ok(pollAfter > 0)
      t.mock.timers.tick(pollAfter)
      state = await send('read')
    } else {
      if (!game.claiming) {
        t.mock.timers.tick(5000)
        assert.equal((await send('read')).version,version)
      }
      assert.ok(game.options.length || (!game.claiming && game.turn === 0))
      const {number,move} = game
      if (game.options.length) state = await send('choose',{number,move,index:0})
      else state = await send('discard',{number,move,index:game.players[0].hand.findIndex(t => t < 34)})
    }
    assert.equal(state.version,version+1)
  }
  assert.equal(state.pollAfter,undefined)
  assert.equal(state.score.totals.reduce((sum,n)=>sum+n,state.score.ledger.jackpot),0)
})

test('a Hard bot can follow a discard or keep the matching tile for a run', () => {
  const three = 2, six = 5, seven = 6 // Characters
  const oneDot = 9, eastWind = 27
  const south = [three,seven,9,9,12,13,15,16,18,19,20,21,22,23,eastWind,eastWind]

  function reply(discard,draw) {
    // Fix the whole deal. The other three hands use dots and bamboo so
    // nobody else can claim East's opening character tile.
    const wall = shuffledWall().sort((a,b) => a-b)
    for (const tile of [...south,discard,draw]) wall.splice(wall.indexOf(tile),1)
    const others = wall.splice(wall.indexOf(oneDot),48)
    const hands = south.flatMap(tile => [others.shift(),tile,others.shift(),others.shift()])
    const game = deal(0,1,{wall:[...hands,discard,draw,...wall]})
    assert.ok(play(game,0,{action:'discard',index:16,number:1,move:0}))
    assert.equal(game.turn,1)
    const move = decision(game,'hard',[],1)
    assert.equal(move.action,'discard')
    assert.ok(play(game,1,move))
    return game.players[1].discards[0]
  }

  assert.equal(reply(seven,eastWind),seven)
  assert.equal(reply(three,eastWind),three)
  assert.equal(reply(seven,six),oneDot)
})
