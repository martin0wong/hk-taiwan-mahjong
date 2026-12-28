import assert from 'node:assert/strict'
import test from 'node:test'
import { groups, entries } from '../public/fan.js'
import { choices, deal, play, tableView, winning } from '../lib/game.js'
import { automatic, price } from '../lib/patterns.js'
import { score } from '../lib/score.js'
import { command } from '../lib/rooms.js'
import { read, save } from '../lib/store.js'

function won(hand, melds = []) {
  const g = deal(0,1,{wall:Array(80).fill(5)})
  g.result = {type:'win',winner:0,from:1}
  g.players[0].hand = hand
  g.players[0].melds = melds
  g.players[0].flowers = []
  g.discardCount = 15
  return g
}

test('every fan entry and tier has a unique editable key, including zero overrides', () => {
  assert.deepEqual(groups.map(g=>g[2].length),[20,18,12,13,11,5,18,8,4])
  assert.equal(entries.length,160)
  const all = Object.fromEntries(entries.map(e=>[e.key,1]))
  assert.equal(Object.keys(all).length,160)
  assert.deepEqual(price(all).map(l=>l.total),entries.map(e=>e.value))
  const custom = Object.fromEntries(entries.map((e,i)=>[e.key,i]))
  assert.deepEqual(price(all,custom).map(l=>l.total),entries.map((_,i)=>i))
})

test('ambiguous shapes use the best grouping for the active point profile', () => {
  const g = won([0,0,0,1,1,1,2,2,2,3,4,5,6,7,8,4,4])
  const first = automatic(g)
  assert.equal(first.same3_1,1)
  assert.equal(first.bigFlat,1)
  assert.equal(first.flat,undefined)
  assert.equal(first.flush,1)
  assert.equal(first.clean,undefined)
  assert.equal(first.noFlower,undefined)
  g.overrides = {hidden3:500}
  const second = automatic(g)
  assert.equal(second.hidden3,1)
  assert.equal(second.same3_1,undefined)
  assert.equal(second.bigFlat,undefined)
  assert.equal(second.clean,1)
})

test('exposed runs use the lower tier only for participating combinations', () => {
  const g = won([3,4,5,6,7,8,9,10,11,12,13,14,30,30],[{type:'chow',tiles:[0,1,2]}])
  const a = automatic(g)
  assert.equal(a.straight_0,1)
  assert.equal(a.meet2_1,1)
  assert.equal(a.meet2_0,1)
  assert.equal(a.closed,undefined)
  assert.equal(a.single,1)
})

const chow = start => ({type:'chow',tiles:[start,start+1,start+2]})
const pung = t => ({type:'pung',tiles:[t,t,t]})

test('正風 follows the round, 正位 follows the seat, and they can coincide', () => {
  const g = won([0,1,2,9,10,11,18,19,20,24,25,26,4,4],[pung(28)])
  g.dealer = 3 // South seat
  g.overrides = {wind:7,otherWind:2}
  const east = automatic(g)
  assert.equal(east.otherWind,1)
  assert.equal(east.wind,undefined)
  assert.equal(east.direction,1)
  const before = score(undefined,g).points.fan
  g.round.wind = 1
  const south = automatic(g)
  assert.equal(south.otherWind,undefined)
  assert.equal(south.wind,1)
  assert.equal(south.direction,1)
  assert.equal(score(undefined,g).points.fan,before+5)
  g.players[0].melds = [pung(27)]
  assert.equal(automatic(g).otherWind,1)
  assert.equal(automatic(g).direction,undefined)
})

test('缺五 excludes honors in the hand or melds and leaves 絕絕 independently adjustable', () => {
  // #10 South wins on the last 1p, with the other three in an exposed pung.
  const g = won([10,11,20,20,23,24,25,9],[pung(9),pung(29),pung(33)])
  g.dealer = 3
  g.players[0].ding = true
  g.players[0].flowers = [37]
  const counts = automatic(g)
  assert.equal(counts.noFive,undefined)
  assert.equal(counts.last,1)
  assert.equal(score(undefined,g).points.fan,19)
  g.corrections = {0:{awards:{...counts,last:0}}}
  assert.equal(score(undefined,g).points.fan,14)
  assert.deepEqual(automatic(g),counts)

  const numbered = won([6,7,8,9,10,11,18,19,20,24,25,26,1,1],[chow(0)])
  assert.equal(automatic(numbered).noFive,1)
  numbered.players[0].melds = [chow(3)]
  assert.equal(automatic(numbered).noFive,undefined)
  numbered.players[0].melds = [chow(0)]
  numbered.players[0].hand.splice(-2,2,27,27)
  numbered.missingWithHonors = true
  assert.equal(automatic(numbered).noFive,undefined)
})

test('a concealed Ding self-draw pays for the draw once and 清龍 absorbs 老少上 in its suit', () => {
  // #13 North draws 9p. The 456 in each suit also earns 三相逢.
  const g = won([3,4,5,9,10,11,12,13,14,15,16,21,22,23,30,30,17])
  g.result.from = 0
  g.dealer = 1
  g.players[0].flowers = [39,34,36,38,40]
  g.players[0].ding = true
  g.players[0].discards = [0,8,1,33,27,20,13,33]
  assert.deepEqual(automatic(g),{flower:5,closedSelf:1,ding:1,straight_1:1,meet3_1:1,flat:1})
  assert.equal(score(undefined,g).points.fan,65)
  g.overrides = {dingSelf:100,ends_1:100,ding:3,closedSelf:7}
  assert.equal(score(undefined,g).points.fan,60)

  // #16 The discarded 9p can complete the pair, keeping both runs closed.
  const pair = won([5,6,7,9,10,11,12,13,14,15,16,17,17,24,25,26,17])
  const a = automatic(pair)
  assert.equal(a.straight_1,1)
  assert.equal(a.meet2_1,1)
  assert.equal(a.ends_1,undefined)
  assert.equal(a.ends_0,undefined)
  const separate = won([0,1,2,3,4,5,6,7,8,9,10,11,15,16,17,28,28])
  assert.equal(automatic(separate).ends_1,1)
})

test('老少上 counts every same-suit terminal pair left after 清龍, including repeated chows', () => {
  // #32 West draws 7m. Both 123s match the same 789s.
  const game = won([5,5,6,7,7,8,8,18,18,19,19,20,20,24,25,26,6])
  game.dealer = 2
  game.interrupted = true
  game.discardCount = 46
  game.result.from = 0
  game.players[0].ding = true
  game.players[0].flowers = [38,36]
  const counts = automatic(game)
  assert.equal(counts.ends_1,2)
  assert.equal(counts.ends_0,undefined)
  assert.equal(counts.same2_1,2)
  assert.equal(counts.meet2_1,2)
  assert.equal(score(undefined,game).points.fan,76)

  const mixed = won([0,1,2,6,7,8,27,27],[chow(0),chow(6),pung(32)])
  assert.equal(automatic(mixed).ends_1,1)
  assert.equal(automatic(mixed).ends_0,3)
  mixed.players[0].melds[2] = chow(3)
  assert.equal(automatic(mixed).ends_1,undefined)
  assert.equal(automatic(mixed).ends_0,1)
})

test('a winning discard opens its chow for 明暗 scoring and preserves 門前清', () => {
  // #15 456p twice, with the second 6p discarded by another player.
  const g = won([12,12,13,13,14,21,21,21,23,23,23,25,25,25,32,32,14])
  const counts = automatic(g)
  assert.equal(counts.same2_0,1)
  assert.equal(counts.same2_1,undefined)
  assert.equal(counts.closed,1)
  assert.equal(counts.hidden3,1)
  g.result.from = 0
  assert.equal(automatic(g).same2_1,1)

  // #14 and #21 complete 789 on a discard.
  const ends = won([9,10,11,12,12,15,17,20,21,22,16],[pung(24),pung(4)])
  assert.equal(automatic(ends).ends_0,1)
  const mixed = won([2,3,3,4,4,5,9,10,11,24,26,30,30,25],[pung(33)])
  assert.equal(automatic(mixed).mixedStraight_0,1)
  const fourCalls = won([0,1,30,30,2],[chow(9),chow(18),pung(7),pung(16)])
  assert.equal(automatic(fourCalls).allOpen,undefined)
  assert.equal(automatic(fourCalls).meet3_0,1)
})

test('相逢 counts each physical pair and prices its own open or closed tier', () => {
  // #18 123m twice × 123p plus 567m × 567s. Only one 123m needs the discard.
  const g = won([0,0,1,2,2,4,5,6,7,7,9,10,11,22,23,24,1])
  g.players[0].ding = true
  g.players[0].flowers = [39,41]
  const a = automatic(g)
  assert.equal(a.same2_0,1)
  assert.equal(a.meet2_0,1)
  assert.equal(a.meet2_1,2)
  assert.equal(score(undefined,g).points.fan,40)
  // #20 The discarded 3s completes the common chow for both matches.
  const b = automatic(won([5,5,11,11,12,12,13,13,21,22,31,31,31,20],[pung(33)]))
  assert.equal(b.same2_1,1)
  assert.equal(b.meet2_0,2)
  assert.equal(b.meet2_1,undefined)
})

test('缺一門 requires exactly two numbered suits and excludes honors unless enabled', () => {
  // 456m 555p 白白白 | 123m 66m 北北北
  const g = won([0,1,2,5,5,30,30,30],[chow(3),{type:'pung',tiles:[13,13,13]},{type:'pung',tiles:[33,33,33]}])
  g.dealer = 1
  g.players[0].ding = true
  assert.equal(automatic(g).missing,undefined)
  g.missingWithHonors = true
  assert.equal(automatic(g).missing,1)
  for (const [a,b] of [[0,9],[0,18],[9,18]]) {
    const two = won([a,a+1,a+2,a+3,a+4,a+5,a+6,a+7,a+8,b,b+1,b+2,b+3,b+4,b+5,b+6,b+6])
    assert.equal(automatic(two).missing,1)
    two.players[0].hand.splice(-2,2,31,31)
    assert.equal(automatic(two).missing,undefined)
    two.missingWithHonors = true
    assert.equal(automatic(two).missing,1)
  }
})

test('聽牌自摸 pays only the combined award even when the host customizes its components', () => {
  // 123m | 123m 77m 999m 34p 中中中 + 5p
  const g = won([0,1,2,6,6,8,8,8,11,12,31,31,31,13],[chow(0)])
  g.result.from = 0
  const p = g.players[0]
  p.ding = true
  p.flowers = [41]
  assert.deepEqual(automatic(g),{flower:1,dingSelf:1,hidden2:1,same2_0:1,dragon:1})
  assert.equal(score(undefined,g).points.value,28)
  g.overrides = {self:100,ding:200,dingSelf:7}
  assert.equal(score(undefined,g).points.value,25)
  p.ding = false
  assert.equal(automatic(g).self,1)
  p.ding = true
  g.result.from = 1
  assert.equal(automatic(g).ding,1)
  assert.equal(automatic(g).dingSelf,undefined)
})

test('all 步高 patterns require consecutive starts and only the longest size scores per family', () => {
  // 234s 456m 567m | 234p 66p 78p + 6p
  const g = won([10,11,12,14,14,15,16,14],[chow(19),chow(3),chow(4)])
  g.players[0].flowers = [36,41]
  g.players[0].ding = true
  assert.equal(automatic(g).mixed3_0,undefined)
  assert.equal(automatic(g).mixed3_1,undefined)
  assert.equal(automatic(g).meet2_0,1)
  g.players[0].melds[0] = chow(20)
  g.players[0].melds[2] = chow(6)
  assert.equal(automatic(g).mixed3_0,1)
  for (const [family,starts] of [['pure',[0,2,4,6]],['mixed',[0,11,22,6]]]) {
    const gaps = won([27,27],[...starts.map(chow),pung(31)])
    assert.equal(automatic(gaps)[family+'4_0'],undefined)
    const consecutive = family === 'pure' ? [0,1,2,3,4] : [0,10,20,3,13]
    for (const n of [3,4,5]) {
      const melds = [...consecutive.slice(0,n).map(chow),...[31,32].slice(0,5-n).map(pung)]
      const counts = automatic(won([27,27],melds))
      for (const size of [3,4,5]) assert.equal(counts[family+size+'_0'],size === n ? 1 : undefined)
    }
  }
})

test('234, 456 and 678 in one suit do not earn 一色三步高', () => {
  // #26 South wins on 8s with an exposed 456s.
  const g = won([5,6,7,19,20,21,23,24,32,32,25],[pung(33),chow(21)])
  g.dealer = 3
  g.players[0].flowers = [41,37]
  g.players[0].ding = true
  assert.deepEqual(automatic(g),{flower:2,dragon:1,ding:1,meet2_0:1})
  assert.equal(score(undefined,g).points.fan,12)
})

test('each physical 三色三步高 combination scores at its own tier', () => {
  // #27 Each 123m can match the same 234s and 345p.
  const g = won([0,1,1,2,2,5,6,7,11,12,13,19,20,21,32,32,0])
  g.players[0].flowers = [38]
  g.players[0].ding = true
  g.result.from = 0
  assert.deepEqual(automatic(g),{ownFlower:1,closedSelf:1,ding:1,same2_1:1,flat:1,mixed3_1:2})
  assert.equal(score(undefined,g).points.fan,52)
  g.result.from = 1
  const counts = automatic(g)
  assert.equal(counts.mixed3_0,1)
  assert.equal(counts.mixed3_1,1)
})

test('十六不搭 excludes 七門齊 for both wait tiers without changing ordinary hands', () => {
  // #23 North draws 5m after Ding, with 冬、菊、蘭.
  const g = won([1,8,11,14,17,18,21,24,27,28,29,30,31,32,32,33,4])
  g.dealer = 1
  g.result.from = 0
  const player = g.players[0]
  player.flowers = [37,40,39]
  player.discards = [16,6,29,16,31,22,13,19]
  player.ding = true
  assert.deepEqual(automatic(g),{flower:2,ownFlower:1,dingSelf:1,apart_0:1})
  assert.equal(score(undefined,g).points.fan,74)

  g.overrides = {seven_1:500}
  player.hand = [0,3,6,10,13,16,20,23,26,27,28,29,30,31,32,33,33]
  assert.deepEqual(automatic(g),{flower:2,ownFlower:1,dingSelf:1,apart_1:1})
  player.hand = [0,1,2,9,10,11,18,19,20,27,27,27,31,31,31,32,32]
  assert.equal(automatic(g).seven_1,1)
})

test('special hands work for the validator, Ding preview and scoring', () => {
  const cases = [
    ['apart_1',[0,3,6,10,13,16,20,23,26,27,28,29,30,31,32,33,33]],
    ['orphans_1',[0,8,9,17,18,26,27,28,29,30,31,32,33,1,2,3,31]],
    ['pairs_1',[0,0,2,2,4,4,9,9,12,12,18,18,26,26,28,28,28]],
  ]
  for (const [key,hand] of cases) {
    const g = won(hand)
    assert.ok(winning(hand))
    assert.ok(automatic(g)[key])
    g.result = null
    const last = g.players[0].hand.pop()
    g.players[0].hand.push(7)
    const option = tableView(g,0).dingOptions.find(o=>o.discard === 7)
    assert.ok(option.waits.includes(last))
  }
  assert.ok(!winning([0,1,6,10,13,16,20,23,26,27,28,29,30,31,32,33,33]))
  assert.ok(!winning([0,0,1,1,2,2,3,3,4,4,4,9,9,9,9,28,28],1))
})

test('flowers, seat winds, dragons and replacement chains score once', () => {
  const g = won([27,27,27,31,31,31,32,32,32,0,1,2,3,4,5,33,33])
  g.result.from = 0
  g.players[0].flowers = [34,35,36,37,38]
  g.replacements = {kongs:1,flowers:2}
  const a = automatic(g)
  assert.equal(a.ownFlower,2)
  assert.equal(a.flower,3)
  assert.equal(a.bouquet,1)
  assert.equal(a.dragons_0,1)
  assert.equal(a.dragon,2)
  assert.equal(a.wind,1)
  assert.equal(a.direction,1)
  assert.equal(a.mixedDraw_1,1)
  assert.equal(a.kongDraw_0,undefined)
  assert.equal(a.flowerDraw_1,undefined)
})

test('robbing an added kong leaves the original pung and cancels the replacement draw', () => {
  const g = deal(0,1,{wall:Array(80).fill(5)})
  g.players[0].melds = [{type:'pung',tiles:[2,2,2]}]
  g.players[0].hand = [2,20]
  g.players[1].hand = [0,1,9,10,11,12,13,14,15,16,17,18,19,20,30,30]
  g.players[2].hand = g.players[3].hand = [5]
  const before = g.wall.length
  assert.ok(play(g,0,{action:'choose',index:0,number:1,move:0}))
  assert.deepEqual(choices(g,1),[{type:'win'},{type:'pass'}])
  const pass = structuredClone(g)
  assert.ok(play(pass,1,{action:'choose',index:1,number:1,move:1}))
  assert.equal(pass.players[0].melds[0].type,'kong')
  assert.ok(pass.wall.length < before)
  assert.ok(play(g,1,{action:'choose',index:0,number:1,move:1}))
  assert.equal(g.wall.length,before)
  assert.equal(g.players[0].melds[0].type,'pung')
  assert.equal(automatic(g).rob,1)
  assert.equal(automatic(g).last,undefined)
})

test('大平糊 excludes 無字花 (#35)', () => {
  const g = won([5,6,13,14,15,15,16,17,17,17,24,25,26,7],[chow(24)])
  g.dealer = 2
  g.players[0].ding = true
  g.interrupted = true
  g.discardCount = 20
  assert.deepEqual(automatic(g),{ding:1,same2_0:1,meet2_0:1,meet2_1:1,mixed3_0:2,bigFlat:1})
  assert.equal(score(undefined,g).points.fan,43)
})

test('雞糊 and 鴨糊 ignore Ding and timing events (#37)', () => {
  const g = won([13,14,19,20,21,23,24,25,28,28,12],[chow(9),pung(3)])
  g.dealer = 2
  g.round = {wind:1,hand:2,repeats:2}
  g.players[0].flowers = [37]
  g.players[0].ding = true
  g.players[0].oneShotUntil = 50
  g.discardCount = 49
  g.interrupted = true
  assert.deepEqual(automatic(g),{flower:1,chicken:1,ding:1,first:1})
  assert.equal(score(undefined,g).points.fan,41)

  // Self-draw with Ding + 爛花 keeps 爛花 and becomes 鴨糊.
  g.result.from = 0
  assert.deepEqual(automatic(g),{flower:1,duck:1,dingSelf:1,first:1})

  // Self-draw with Ding + 無花 replaces 無花 with 鴨糊.
  g.players[0].flowers = []
  assert.deepEqual(automatic(g),{duck:1,dingSelf:1,first:1})

  // A zero override on a second real pattern must not create 雞糊.
  g.result.from = 1
  g.players[0].flowers = [37]
  g.players[0].hand = [13,14,19,20,21,23,24,25,4,4,12]
  g.overrides = {eyes:0}
  const counts = automatic(g)
  assert.equal(counts.chicken,undefined)
  assert.equal(counts.eyes,1)
  assert.equal(counts.flower,1)
})

test('host-only settings lock at deal, count corrections reprice on server and defaults can be restored', async () => {
  const {code,token} = await command({action:'create',name:'A'})
  const send = (action,extra={})=>command({action,code,token,...extra})
  const guest = await send('join',{name:'B'})
  await send('join',{name:'C'})
  await send('join',{name:'D'})
  const config = {version:4,custom:true,values:{flush:321,self:0,closed:5}}
  assert.ok((await send('settings',{...config,token:guest.token})).error)
  for (const values of [{x:1},{self:-1},{self:0.5},{self:'1'},{self:10000},[],null,{constructor:1}]) {
    assert.equal((await send('settings',{...config,values})).error,'invalid')
  }
  const settings = (await send('settings',config)).settings
  assert.deepEqual(settings,{custom:true,values:{flush:321,self:0}})
  assert.deepEqual((await send('read',{token:guest.token})).settings,settings)
  await send('start',{version:5})
  assert.ok((await send('settings',{...config,version:6})).error)
  const raw = await read(code)
  const room = JSON.parse(raw)
  room.game = {...deal(0,6,{wall:Array(80).fill(5)}),overrides:room.game.overrides}
  room.game.players[0].hand = [0,1,2,3,4,5,6,7,8,0,1,2,3,4,5,8,8]
  assert.ok(await save(code,raw,room))
  const result = await send('choose',{number:6,move:0,index:0})
  const lines = result.score.points.lines
  assert.equal(lines.find(l=>l.key==='flush').value,321)
  assert.equal(lines.find(l=>l.key==='self').value,0)
  assert.equal(result.score.points.value,score(room.ledger,{...room.game,result:result.game.result}).points.value)
  const disabled = await send('settings',{...config,version:7,custom:false})
  assert.deepEqual(disabled.score,result.score)
  assert.equal(disabled.settings.values.flush,321)
  const review = {version:8,awards:{flush:1,twoWins:1}}
  assert.ok((await send('review',{...review,token:guest.token})).error)
  assert.ok((await send('review',{...review,awards:{unknown:1}})).error)
  assert.ok((await send('review',{...review,awards:{flush:9}})).error)
  const edited = await send('review',review)
  assert.equal(edited.score.points.value,336)
  assert.deepEqual(edited.score.totals,[1008,-336,-336,-336])
  assert.ok((await send('review',review)).error)
  const restored = await send('review',{version:9,awards:null})
  assert.deepEqual(restored.score,result.score)
  const next = await send('start',{version:10})
  assert.deepEqual(next.handValues,{})
  assert.deepEqual(JSON.parse(await read(code)).ledger,result.score.ledger)
})
