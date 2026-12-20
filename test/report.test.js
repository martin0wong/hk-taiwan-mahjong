import test from 'node:test'
import assert from 'node:assert/strict'
import { entries } from '../public/fan.js'
import { deal } from '../lib/game.js'
import { buildReport } from '../lib/report.js'

function won() {
  const game = deal(0,1,{wall:Array(80).fill(3)})
  Object.assign(game.players[0], {
    hand:[0,1,2,6,6,8,8,8,11,12,31,31,31,13],
    melds:[{type:'chow',tiles:[0,1,2]}], flowers:[41], discards:[26],
    ding:true, dingIndex:0, oneShotUntil:15,
  })
  game.result = {type:'win',winner:0,from:0}
  game.discardCount = 18
  return game
}

test('reports recompute the automatic fan, including zero overrides, independently of host edits', () => {
  const game = won()
  game.overrides = {dingSelf:7,missing:0,flush:777}
  game.corrections = {0:{awards:{self:1},extraFan:9999}}
  const before = structuredClone(game)
  const { title, body } = buildReport(game,0,{flower:1,hidden2:1,same2_0:1,dragon:1,missing:1})
  assert.equal(title,'Scoring · 計番 · 聽牌自摸 / 缺一門')
  assert.ok(body.includes('Automatic **20 fan** → Player correction **13 fan**'))
  assert.ok(body.includes('聽牌自摸 · Ding self-draw | 7 (custom) | 1 | **0**'))
  assert.ok(body.includes('缺一門 · One suit missing | 0 (custom) | 0 | **1**'))
  assert.ok(body.includes('flush=777'))
  assert.ok(body.includes('E | 9s | chow [1m 2m 3m] | 竹 | Ding at discard 1'))
  assert.ok(body.includes('One shot through discard 15'))
  assert.doesNotMatch(body,/9999/)
  assert.deepEqual(game,before)
})

test('private fields, wall order, other hands and concealed kong identities never enter reports', () => {
  const game = won()
  game.players[2].melds = [{type:'concealed',tiles:[24,24,24,24]}]
  game.players[3].discards = [27,31,32,33]
  const report = buildReport(game,0,{})
  game.players[2].melds[0].tiles.fill(22)
  game.players[1].hand.fill(23)
  game.wall.fill(25)
  game.players[0].name = game.players[1].token = game.roomCode = 'PRIVATE'
  game.exchange = {selections:['PRIVATE']}
  assert.deepEqual(buildReport(game,0,{}),report)
  assert.ok(report.body.includes('W | - | concealed kong | - | -'))
  assert.ok(report.body.includes('N | 1z 5z 6z 7z | - | - | -'))
  assert.doesNotMatch(report.body,/PRIVATE|[5678]s/)
  assert.throws(() => buildReport(game,1,{}),/Invalid report winner/)
})

test('a shared tile completes only the selected winning hand, with winds relative to dealer', () => {
  const game = won()
  game.dealer = 3
  game.players[0].melds = [{type:'pung',tiles:[2,2,2]}]
  game.players[1].hand = [0,1,9,10,11,12,13,14,15,16,17,18,19,20,27,27]
  game.players[2].hand = [0,1,9,10,11,12,13,14,15,16,17,18,19,20,28,28]
  game.result = {type:'win',winner:2,winners:[2,1],tile:2,from:0,rob:true}
  const {body} = buildReport(game,1,{})
  assert.ok(body.includes('Reported seat **W** · Winners N, W · Robbed kong from S'))
  assert.ok(body.includes('1s 2s 3s 1z 1z` + winning tile `3m`'))
  assert.doesNotMatch(body,/2z 2z/)
  assert.match(body,/搶槓 · Rob a kong/)
  assert.match(body,/一炮雙響 · Two winners/)
})

test('discard chronology includes called declarations and a winning discard only for complete logs', () => {
  const game = won()
  game.result.from = 1
  game.discardHistory = [
    {seat:0,tile:26,ding:true}, {seat:1,tile:27,ding:true,claim:'pung'},
    {seat:3,tile:28,ding:false}, {seat:1,tile:13,ding:false,claim:'win'},
  ]
  assert.doesNotMatch(buildReport(game,0,{}).body,/Discard order/)
  game.discardCount = 4
  const {body} = buildReport(game,0,{})
  assert.ok(body.includes('E-9s/ding S-1z/ding/pung N-2z S-5p/win'))
  assert.ok(body.includes('Discard from S'))
})

test('flower wins distinguish the replacement tile and show the reported seat’s own concealed kong', () => {
  const game = won()
  game.players[0].melds = [{type:'concealed',tiles:[22,22,22,22]}]
  game.players[0].flowers = [34,35,36,37,38,39,40,41]
  game.result = {type:'win',winner:0,from:1,flower:'sevenRob'}
  const {body} = buildReport(game,0,{oneRob:1})
  assert.match(body,/七搶一 from S/)
  assert.ok(body.includes('replacement `5p`'))
  assert.ok(body.includes('concealed [5s 5s 5s 5s] | 春 夏 秋 冬 梅 蘭 菊 竹'))
})

test('large drafts retain fan counts in a compact URL', () => {
  const game = won()
  for (const p of game.players) p.discards = Array(19).fill(0)
  game.discardCount = 76
  game.discardHistory = Array.from({length:76},(_,i)=>({seat:i%4,tile:i%34,ding:i<4}))
  game.overrides = Object.fromEntries(entries.map(e=>[e.key,9999]))
  const report = buildReport(game,0,Object.fromEntries(entries.map(e=>[e.key,8])))
  assert.ok(new URLSearchParams(report).toString().length <= 7000)
  assert.match(report.body,/dingSelf 9999 1 8/)
  assert.match(report.body,/pureSky 9999 0 8/)
})
