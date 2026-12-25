import test from 'node:test'
import assert from 'node:assert/strict'
import { choices, deal, play, tableView } from '../lib/game.js'
import { emptyLedger, score, settleHand } from '../lib/score.js'
import { command } from '../lib/rooms.js'
import { read, save } from '../lib/store.js'
import { unseenTiles } from '../public/unseen.js'

function readyGame() {
  const game = deal(0,5,{wall:Array(80).fill(5)})
  game.players[0].flowers = []
  // Five complete sets, a lone red dragon and an unwanted white dragon.
  game.players[0].hand = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27,31,33]
  for (const seat of [1,2,3]) game.players[seat].hand = [6]
  game.wall = [12,13,14,27,15]
  return game
}
const act = (g,seat,action,index) => play(g,seat,{ action,index,number:g.number,move:g.move })

test('Ding waits are private, validated and based only on visible copies', () => {
  const g = readyGame()
  assert.deepEqual(tableView(g,0).dingWaits,[])
  assert.deepEqual(tableView(g,0).dingOptions, [
    { discard:31, waits:[33] }, { discard:33, waits:[31] },
  ])
  assert.deepEqual(tableView(g,1).dingOptions, [])
  assert.ok(!act(g,0,'ding',0))
  assert.ok(!act(g,1,'ding',0))
  g.players[2].discards = [31,31,31]
  assert.ok(!act(g,0,'ding',16))
  assert.equal(g.players[0].ding,false)
  assert.ok(act(g,0,'ding',15))
  assert.equal(tableView(g,2).players[0].ding,true)
  assert.deepEqual(tableView(g,0).dingWaits,[33])
  for (const other of [1,2,3]) {
    const view = tableView(g,other)
    assert.deepEqual(view.dingWaits,[])
    assert.equal(view.players[0].dingWaits,undefined)
  }
  assert.equal(g.players[0].dingIndex,0)
})

test('Ding counts use the same visible copies in the full game and private seat view', () => {
  const g = readyGame()
  g.players[0].hand = [0,1,2,3,4,5,9,10,11,18,19,20,22,23,27,27,33]
  g.players[0].discards = [21]
  g.players[1].discards = [21,24]
  g.players[2].melds = [{type:'chow',tiles:[20,21,22]}]
  g.players[3].hand = [21,24]
  g.players[3].melds = [{type:'concealed',tiles:[7,7,7,7]}]
  const view = tableView(g,0)
  const left = unseenTiles(view.players,0)
  assert.deepEqual(left,unseenTiles(g.players,0))
  assert.equal(left[7],4)
  assert.equal(unseenTiles(tableView(g,3).players,3)[7],0)
  const option = view.dingOptions.find(o => o.discard === 33)
  assert.deepEqual(option.waits,[21,24])
  assert.deepEqual(option.waits.map(tile => left[tile]),[1,3])
  assert.equal(left[27],2)
  assert.equal(left[33],3)
  assert.ok(act(g,0,'ding',16))
  assert.deepEqual(unseenTiles(tableView(g,0).players,0),left)
  assert.deepEqual(tableView(g,0).dingWaits,option.waits)
})

test('the private indicator keeps exhausted waits through a pass and reconnect', () => {
  const g = readyGame()
  g.players[0].hand = [0,1,2,3,4,5,9,10,11,18,19,20,22,23,27,27,33]
  g.players[1].discards = [21,21,21]
  g.players[1].hand = [21]
  g.players[2].discards = [24]
  g.players[3].hand = [24,24]
  const counts = () => {
    const view = tableView(JSON.parse(JSON.stringify(g)),0)
    assert.deepEqual(view.dingWaits,[21,24])
    const left = unseenTiles(view.players,0,view.last)
    return view.dingWaits.map(tile => left[tile])
  }
  assert.ok(act(g,0,'ding',16))
  assert.deepEqual(counts(),[1,3])
  assert.ok(act(g,1,'discard',0))
  assert.deepEqual(choices(g,0),[{type:'win'},{type:'pass'}])
  assert.deepEqual(counts(),[0,3])
  assert.ok(act(g,0,'choose',1))
  assert.deepEqual(counts(),[0,3])
})

test('the fourth tile of a pending added kong is visible exactly once', () => {
  const g = readyGame()
  g.players[0].hand = [0,1,2,3,4,5,9,10,11,18,19,20,22,23,27,27,33]
  g.players[1].melds = [{type:'pung',tiles:[21,21,21]}]
  g.wall[0] = 21
  assert.ok(act(g,0,'ding',16))
  assert.ok(act(g,1,'choose',choices(g,1).findIndex(o => o.type === 'add')))
  const during = tableView(g,0)
  assert.equal(during.last.rob,true)
  assert.equal(unseenTiles(during.players,0,during.last)[21],0)
  assert.ok(act(g,0,'choose',1))
  const after = tableView(g,0)
  assert.equal(after.players[1].melds[0].type,'kong')
  assert.equal(unseenTiles(after.players,0,after.last)[21],0)
})

test('a sixteen unconnected declaration keeps all sixteen wait faces', () => {
  const g = readyGame()
  const faces = [0,3,6,10,13,16,20,23,26,27,28,29,30,31,32,33]
  g.players[0].hand = [...faces,7]
  assert.ok(act(g,0,'ding',16))
  assert.deepEqual(tableView(g,0).dingWaits,faces)
})

test('a tile discarded to wait on its own face is counted exactly once', () => {
  const g = readyGame()
  g.players[0].hand[16] = 31
  g.players[2].discards = [31]
  const view = tableView(g,0)
  assert.deepEqual(view.dingOptions.find(o => o.discard === 31).waits,[31])
  assert.equal(unseenTiles(view.players,0)[31],1)
  g.players[3].discards = [31]
  assert.ok(!tableView(g,0).dingOptions.some(o => o.discard === 31))
})

test('a declared player can only discard the draw, even with four matching tiles', () => {
  const g = readyGame()
  assert.ok(act(g,0,'ding',16))
  for (const seat of [1,2,3]) assert.ok(act(g,seat,'discard',1))
  assert.equal(g.turn,0)
  assert.deepEqual(choices(g,0),[])
  assert.ok(!act(g,0,'discard',12))
  assert.ok(!act(g,0,'ding',16))
  assert.ok(act(g,0,'discard',16))
})

test('Ding can still win on a discard or self-draw but cannot chow, pung or kong', () => {
  const g = readyGame()
  assert.ok(act(g,0,'ding',16))
  g.players[1].hand = [27]
  assert.ok(act(g,1,'discard',0))
  assert.equal(g.turn,2)
  g.players[2].hand = [31]
  assert.ok(act(g,2,'discard',0))
  assert.deepEqual(choices(g,0),[{type:'win'},{type:'pass'}])
  assert.ok(act(g,0,'choose',0))
  assert.deepEqual(tableView(g,0).dingWaits,[])
  const points = score(emptyLedger(),g).points
  assert.deepEqual(Object.fromEntries(points.lines.map(l => [l.key,l.total])),{
    noFlower:1, five_1:15, skyDing:40, first:5, early4:40,
    closed:5, single:2, meet3_1:20, wind:1, direction:1,
  })
  assert.equal(points.value,135)
  const h = readyGame()
  h.wall[3] = 31
  assert.ok(act(h,0,'ding',16))
  for (const i of [1,2,3]) assert.ok(act(h,i,'discard',1))
  assert.deepEqual(choices(h,0),[{type:'win'}])
  assert.ok(act(h,0,'choose',0))
  assert.deepEqual(score(emptyLedger(),h).totals,[423,-141,-141,-141])
})

test('an open hand can declare and a claimed declaration tile leaves no false marker', () => {
  const g = readyGame()
  g.players[0].hand.splice(0,3)
  g.players[0].melds.push({type:'chow',tiles:[0,1,2]})
  g.players[1].hand = [33,33]
  assert.ok(act(g,0,'ding',13))
  assert.ok(act(g,1,'choose',0))
  assert.equal(g.players[0].ding,true)
  assert.equal(g.players[0].dingIndex,undefined)
  assert.deepEqual(tableView(g,0).dingWaits,[31])
  assert.equal(g.players[0].oneShotUntil,undefined)
})

test('食聽牌 follows the actual declaration discard, including shared wins and a later identical tile', () => {
  const g = readyGame()
  // Both opponents wait for 白. East declares by discarding 白, then draws
  // and discards the fourth copy on the next turn if both opponents pass.
  for (const i of [1,2]) g.players[i].hand = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,33]
  g.wall = [28,29,30,33,8]
  assert.ok(act(g,0,'ding',16))
  const later = structuredClone(g)
  for (const seat of [1,2]) {
    assert.ok(act(g,seat,'choose',0))
    const pass = choices(later,seat).findIndex(o => o.type === 'pass')
    assert.ok(act(later,seat,'choose',pass))
  }
  assert.equal(g.players[0].dingIndex,undefined)
  assert.deepEqual(g.result.winners,[1,2])
  for (const seat of [1,2,3,0]) {
    assert.ok(act(later,seat,'discard',later.players[seat].hand.length-1))
  }
  for (const seat of [1,2]) assert.ok(act(later,seat,'choose',0))
  const bonus = game => Object.values(score(undefined,game).byWinner)
    .map(p => p.lines.find(l => l.key === 'offDing')?.total ?? 0)
  assert.deepEqual(bonus(g),[5,5])
  assert.deepEqual(bonus(later),[0,0])
})

test('一發 covers the first uninterrupted draw, then expires before later wins', () => {
  for (const at of [0,1,2,3,4,7]) {
    const g = readyGame()
    g.wall = [12,13,14,15,16,17,18,19,20]
    g.wall[at] = 31
    g.players[0].discards = [32]
    g.discardCount = 12
    assert.ok(act(g,0,'ding',16))
    for (let j=0;j<=at;j++) {
      const seat = g.turn
      if (j===at && seat===0) break
      assert.ok(act(g,seat,'discard',g.players[seat].hand.length-1))
    }
    assert.ok(act(g,0,'choose',0))
    const result = score(emptyLedger(),g)
    assert.equal(result.points.lines.some(l=>l.key==='first'),at<=3)
    if (at>3) {
      g.players[0].oneShotUntil = 16
      assert.deepEqual(score(emptyLedger(),g),result)
    }
  }
})

function win(previous,winner,from,extraFan=0) {
  const game = {players:[{},{},{},{}],result:{type:'win',winner,from},extraFan}
  const outcome = settleHand(previous,game,winner === from ? {self:1} : {})
  assert.equal(outcome.totals.reduce((a,b)=>a+b),0)
  return outcome
}

test('pull rounds up, draw preserves, third settles and a new chain starts', () => {
  const first = win(emptyLedger(),0,1,6)
  assert.deepEqual(first.totals,[11,-11,0,0])
  const second = win(first.ledger,0,1,3)
  assert.deepEqual(second.ledger.pulls,[{from:1,to:0,count:2,amount:25}])
  const draw = score(second.ledger,{result:{type:'draw'}})
  assert.deepEqual(draw.ledger,second.ledger)
  const third = win(draw.ledger,0,1)
  assert.deepEqual(third.ledger.settled,[43,-43,0,0])
  assert.deepEqual(third.ledger.pulls,[])
  assert.equal(third.payments[0].reason,'cut')
  assert.equal(win(third.ledger,0,1).ledger.pulls[0].count,1)
})

test('same winner retains unrelated pulls, reversal halves only the direct pair', () => {
  const a = win(emptyLedger(),0,1,6)
  const b = win(a.ledger,0,2,2)
  assert.deepEqual(b.totals,[18,-11,-7,0])
  const c = win(b.ledger,1,0,4)
  assert.deepEqual(c.ledger.settled,[12,-5,-7,0])
  assert.deepEqual(c.totals,[3,4,-7,0])
  assert.deepEqual(win(b.ledger,1,3).ledger.settled,b.totals)
  const self = win(b.ledger,1,1)
  assert.deepEqual(self.ledger.settled,c.ledger.settled)
  assert.deepEqual(self.totals,[6,13,-13,-6])
  const repeated = win(a.ledger,0,0)
  assert.deepEqual(repeated.totals,[35,-23,-6,-6])
  assert.deepEqual(a.totals,[11,-11,0,0])
})

test('room host can revise other fan and close the room with the corrected totals', async () => {
  const {token,code} = await command({action:'create',name:'Host'})
  const send = (action,extra) => command({token,code,action,...extra})
  const guest = await send('join',{name:'Two'})
  await send('join',{name:'Three'})
  await send('join',{name:'Four'})
  await send('start',{version:4})
  const raw = await read(code)
  const room = JSON.parse(raw)
  room.game = readyGame()
  room.game.players[1].hand = [31]
  assert.ok(await save(code,raw,room))
  await send('ding',{move:0,number:5,index:16})
  const discarded = await send('discard',{token:guest.token,move:2,number:5,index:0})
  const result = await send('choose',{move:discarded.game.move,number:5,index:0})
  const version = result.version
  assert.deepEqual(result.score.totals,[135,-135,0,0])
  assert.ok((await send('score',{token:guest.token,version,extraFan:3})).error)
  assert.ok((await send('settle',{token:guest.token,version})).error)
  assert.ok((await send('score',{version,extraFan:-1})).error)
  const revised = await send('score',{version,extraFan:4})
  assert.deepEqual(revised.score.totals,[139,-139,0,0])
  assert.ok((await send('score',{version,extraFan:12})).error)
  const corrected = await send('score',{version:revised.version,extraFan:7})
  assert.deepEqual(corrected.score.totals,[142,-142,0,0])
  assert.equal((await send('settle',{version})).error,'stale')
  const settled = await send('settle',{version:corrected.version})
  assert.deepEqual(settled,{left:true,final:{seat:0,names:['Host','Two','Three','Four'],
    bots:[false,false,false,false],totals:[142,-142,0,0]}})
  assert.deepEqual(await send('read',{token:guest.token}),{left:true,final:{...settled.final,seat:1}})
  assert.deepEqual(await send('settle',{version:corrected.version}),settled)
  assert.equal((await send('score',{version:corrected.version,extraFan:9})).error,'stale')
  assert.equal((await send('start',{version:corrected.version})).error,'stale')
  assert.equal((await send('join',{name:'Late'})).error,'missing')
  assert.equal((await send('read',{token:'outsider'})).error,'missing')
  assert.equal(JSON.parse(await read(code)).game,undefined)
})
