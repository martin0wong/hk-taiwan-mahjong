import test from 'node:test'
import assert from 'node:assert/strict'
import { choices, deal, play, tableView } from '../lib/game.js'
import { emptyLedger, score } from '../lib/score.js'
import { command } from '../lib/rooms.js'
import { read, save } from '../lib/store.js'

function discardGame() {
  const g = deal(0, 7, {wall:Array(80).fill(5)})
  g.players[0].hand = [2]
  for (const i of [1,2,3]) {
    g.players[i].hand = [0,1,9,10,11,12,13,14,15,16,17,18,19,20,26+i,26+i]
  }
  g.discardCount = 15
  assert.ok(play(g,0,{action:'discard',index:0,number:7,move:0}))
  return g
}

function vote(g, seat, type = 'win') {
  const index = choices(g,seat).findIndex(c => c.type === type)
  assert.ok(play(g,seat,{action:'choose',number:7,move:1,index}))
}

test('all winners share a single physical discard, even if the nearest seat clicks first', () => {
  const g = discardGame()
  vote(g,1)
  assert.equal(g.result,null)
  assert.deepEqual(choices(g,1),[])
  vote(g,3)
  assert.equal(g.result,null)
  vote(g,2)
  assert.deepEqual(g.result.winners,[1,2,3])
  assert.equal(g.result.tile,2)
  assert.deepEqual(g.players[0].discards,[])
  assert.equal(g.players.flatMap(p => p.hand).includes(2),false)
  const view = tableView(g,1)
  assert.equal(view.players[0].hand,null)
  const {byWinner,totals} = score(emptyLedger(),g)
  for (const i of [1,2,3]) {
    assert.equal(view.players[i].hand.length,17)
    assert.equal(view.players[i].hand.at(-1),2)
    const {lines,value} = byWinner[i]
    assert.equal(lines.find(l => l.key === 'threeWins').total,20)
    assert.ok(!lines.some(l => l.key === 'twoWins'))
    assert.equal(totals[i],value)
  }
  assert.equal(totals.reduce((a,b)=>a+b),0)
})

test('a pass reduces the bonus, and lower claims do not delay a win', () => {
  const g = discardGame()
  g.overrides = {twoWins:47}
  vote(g,3)
  vote(g,2)
  vote(g,1,'pass')
  assert.deepEqual(g.result.winners,[2,3])
  assert.equal(tableView(g,0).players[1].hand,null)
  const {byWinner} = score(emptyLedger(),g)
  for (const seat of [2,3]) {
    assert.equal(byWinner[seat].lines.find(l=>l.key==='twoWins').total,47)
    assert.ok(!byWinner[seat].lines.some(l=>l.key==='threeWins'))
  }
  const single = discardGame()
  vote(single,3)
  vote(single,2,'pass')
  vote(single,1,'chow')
  assert.deepEqual(single.result,{type:'win',winner:3,from:0})
  assert.ok(!score(emptyLedger(),single).points.lines.some(l=>l.key==='twoWins'))
  const other = discardGame()
  other.players[1].hand = [2,2]
  vote(other,2)
  vote(other,3)
  assert.deepEqual(other.result.winners,[2,3])
})

test('multiple players can rob the same added kong, leaving the original pung intact', () => {
  const g = discardGame()
  g.votes = g.last = null
  g.move = 0
  g.drawn = true
  g.players[0].hand = [2]
  g.players[0].discards = []
  g.players[0].melds = [{type:'pung',tiles:[2,2,2]}]
  assert.ok(play(g,0,{action:'choose',index:0,number:7,move:0}))
  vote(g,3,'pass')
  vote(g,1)
  vote(g,2)
  assert.equal(g.players[0].melds[0].type,'pung')
  assert.deepEqual(g.result.winners,[1,2])
  for (const p of Object.values(score(emptyLedger(),g).byWinner)) {
    assert.equal(p.lines.find(l=>l.key==='twoWins').total,10)
    assert.equal(p.lines.find(l=>l.key==='rob').count,1)
  }
})

test('pulls repeat, cut, reverse and settle between co-winners exactly once', () => {
  const g = discardGame()
  for (const i of [2,1,3]) vote(g,i)
  g.corrections = {1:{awards:{},extraFan:1},2:{awards:{}},3:{awards:{},extraFan:4}}
  const previous = {settled:[0,0,0,0],pulls:[
    {from:0,to:1,count:1,amount:11},
    {from:0,to:2,count:2,amount:25},
    {from:3,to:0,count:1,amount:13},
    {from:1,to:2,count:1,amount:9},
  ]}
  const before = structuredClone(previous)
  const outcome = score(previous,g)
  assert.deepEqual(outcome.ledger.pulls,[
    {from:0,to:1,count:2,amount:23},
    {from:0,to:3,count:1,amount:9},
  ])
  assert.deepEqual(outcome.payments.map(p=>[p.from,p.to,p.amount,p.reason]),[
    [3,0,6,'half'],[1,2,9,'full'],[0,2,43,'cut'],
  ])
  assert.deepEqual(outcome.totals,[-69,14,52,3])
  assert.deepEqual(score(previous,g),outcome)
  g.settled = true
  const closed = score(previous,g)
  assert.deepEqual(closed.ledger.settled,outcome.totals)
  assert.deepEqual(closed.ledger.pulls,[])
  assert.deepEqual(previous,before)
})

test('concurrent claims, per-winner host review, corrections, reset and dealer retention', async () => {
  const {code,token} = await command({action:'create',name:'A'})
  const send = (action,extra={}) => command({code,token,action,...extra})
  const tokens = [token]
  for (const name of ['B','C','D']) tokens.push((await send('join',{name})).token)
  const raw = await read(code)
  const room = JSON.parse(raw)
  room.game = discardGame()
  room.game.dealer = 3
  room.ledger = {settled:[0,0,0,0],pulls:[{from:0,to:1,count:1,amount:11},{from:2,to:3,count:1,amount:7}]}
  assert.ok(await save(code,raw,room))
  const votes = await Promise.all([1,2,3].map(i=>send('choose',{token:tokens[i],index:i===2?1:0,number:7,move:1})))
  assert.ok(votes.every(v=>!v.error))
  const start = await send('read')
  assert.deepEqual(start.game.result.winners,[1,3])
  assert.ok(start.score.ledger.pulls.some(p=>p.from===2 && p.to===3 && p.amount===7))
  const change = {version:start.version,winner:3,extraFan:7}
  for (const winner of [undefined,0,2,'3']) assert.equal((await send('score',{...change,winner})).error,'invalid')
  assert.ok((await send('score',{...change,token:tokens[3]})).error)
  const extra = await send('score',change)
  assert.deepEqual(extra.score.byWinner[1],start.score.byWinner[1])
  assert.equal(extra.score.totals[3],start.score.totals[3]+7)
  const edit = await send('review',{version:extra.version,winner:1,awards:{twoWins:1}})
  assert.equal(edit.score.totals[1],32)
  assert.deepEqual(edit.score.byWinner[3],extra.score.byWinner[3])
  const reset = await send('review',{version:edit.version,winner:1,awards:null})
  assert.deepEqual(reset.score,extra.score)
  const next = await send('start',{version:reset.version})
  assert.equal(next.game.dealer,3)
  assert.deepEqual(next.game.round,{wind:0,hand:1,repeats:1})
  assert.deepEqual(JSON.parse(await read(code)).ledger,reset.score.ledger)
})
