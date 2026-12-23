import test from 'node:test'
import assert from 'node:assert/strict'
import { choices, deal, play, tableView } from '../lib/game.js'
import { score } from '../lib/score.js'
import { command } from '../lib/rooms.js'
import { read } from '../lib/store.js'

const six = [34,35,36,37,38,39]
const act = (g,seat,action,index) => play(g,seat,{action,index,number:g.number,move:g.move})
const options = g => choices(g,g.turn).map(o=>o.type)
function decide(g,type) {
  assert.ok(act(g,g.turn,'choose',options(g).indexOf(type)))
}

function drawFlower(mine, other, tail = [7,8], oneRob = true) {
  const g = deal(0, 5, {wall:Array(80).fill(3),oneRob})
  g.players[0].hand = [33]
  g.players[1].hand = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27,31]
  g.players[1].flowers = mine
  g.players[2].flowers = other
  g.wall = [41,...tail]
  assert.ok(act(g,0,'discard',0))
  assert.equal(g.turn,1)
  return g
}

test('七搶一 takes the exposed flower, replenishes from the tail and counts a kong as three', () => {
  const g = drawFlower([...six],[40])
  g.players[1].hand.splice(0,3)
  g.players[1].melds = [{type:'concealed',tiles:[0,0,0,0]}]
  assert.deepEqual(options(g),['sevenRob','reveal'])
  const pass = structuredClone(g)
  decide(pass,'reveal')
  assert.equal(pass.result,null)
  assert.equal(pass.players[1].hand.at(-1),8)
  assert.equal(pass.players[1].flowers.length,7)
  assert.deepEqual(pass.players[2].flowers,[40])
  decide(g,'sevenRob')
  assert.deepEqual(g.result,{type:'win',winner:1,from:2,flower:'sevenRob'})
  assert.equal(g.players[1].hand.length,14)
  assert.equal(g.players[1].hand.at(-1),8)
  assert.deepEqual(g.wall,[7])
  assert.deepEqual(g.players[2].flowers,[])
  assert.deepEqual(g.players[1].flowers.sort(),[...six,40,41])
  const out = score(undefined,g)
  assert.deepEqual(out.points.lines,[{key:'sevenRob',count:1,value:30,total:30}])
  assert.deepEqual(out.totals,[0,35,-35,0])
})

test('一搶七 claims from the seven-holder, exposing instead yields 七搶一 to that player', () => {
  const g = drawFlower([],[...six,40],[9])
  assert.deepEqual(options(g),['oneRob','reveal','hide'])
  const expose = structuredClone(g)
  g.overrides = {oneRob:43}
  decide(g,'oneRob')
  assert.deepEqual(g.result,{type:'win',winner:1,from:2,flower:'oneRob'})
  assert.deepEqual(score(undefined,g).totals,[0,48,-48,0])
  assert.equal(g.players[1].hand.length,17)
  assert.equal(g.players[1].flowers.length,8)
  assert.equal(g.wall.length,0)
  decide(expose,'reveal')
  assert.deepEqual(expose.result,{type:'win',winner:2,from:1,flower:'sevenRob'})
  assert.deepEqual(score(undefined,expose).totals,[0,-35,35,0])
  assert.equal(expose.players[2].hand.length,17)
  assert.equal(expose.players[2].hand.at(-1),9)
  assert.equal(expose.players[1].hand.length,16)
})

test('the last flower with no replacement is a draw and preserves all pulls', () => {
  for (const type of ['oneRob','sevenRob','reveal']) {
    const g = type === 'sevenRob' ? drawFlower([...six],[40],[]) : drawFlower([],[...six,40],[])
    decide(g,type)
    assert.deepEqual(g.result,{type:'draw',reason:'noReplacement'})
    assert.deepEqual(g.wall,[])
    const old = {settled:[1,-6,0,0],pulls:[{from:1,to:2,count:2,amount:17}],jackpot:5}
    const result = score(old,g)
    assert.deepEqual(result.ledger,old)
    assert.deepEqual(result.payments,[])
    assert.equal(result.points,null)
  }
})

test('相公 is private and irrevocable, blocks claims, Ding and flower discards but still allows play', () => {
  const g = drawFlower([],[...six,40],[6,7,8,9],false)
  assert.deepEqual(options(g),['reveal','hide'])
  const view = tableView(g,2)
  assert.deepEqual(view.options,[])
  assert.equal(view.decidingFlower,false)
  assert.equal(view.players[1].hand,null)
  assert.equal(view.players[1].count,17)
  assert.deepEqual(view.players[1].flowers,[])
  assert.deepEqual(tableView(g,1).dingOptions,[])
  assert.ok(!act(g,1,'discard',0))
  assert.ok(!act(g,2,'choose',1))
  const before = g.move
  decide(g,'hide')
  assert.ok(!play(g,1,{action:'choose',index:0,number:5,move:before}))
  assert.equal(tableView(g,1).dead,true)
  assert.equal(tableView(g,2).dead,false)
  assert.deepEqual(g.players[1].flowers,[])
  assert.deepEqual(g.wall,[6,7,8,9])
  assert.ok(!act(g,1,'discard',16))
  assert.ok(!act(g,1,'ding',0))
  assert.ok(act(g,1,'discard',0))
  assert.equal(g.players[1].hand.at(-1),41)
  g.players[2].hand = [27]
  assert.ok(act(g,2,'discard',0))
  assert.deepEqual(choices(g,1),[])
  assert.equal(g.turn,3)
  for (const i of [3,0]) assert.ok(act(g,i,'discard',g.players[i].hand.length-1))
  assert.equal(g.turn,1)
  assert.deepEqual(choices(g,1),[])
  assert.equal(g.players[1].hand.at(-1),9)
  assert.ok(act(g,1,'discard',16))
  assert.equal(g.result.type,'draw')
})

test('hiding a dangerous flower after Ding permits one regular discard and keeps the hand dead', () => {
  const g = drawFlower([],[...six,40])
  g.players[1].ding = true
  decide(g,'hide')
  assert.ok(!act(g,1,'discard',16))
  assert.ok(act(g,1,'discard',0))
  assert.equal(g.turn,2)
  assert.equal(g.players[1].dead,true)
})

test('defense works before a seventh flower is exposed, even during a replacement chain', () => {
  const g = drawFlower([], [...six], [7,40])
  assert.deepEqual(options(g),['reveal','hide'])
  decide(g,'hide')
  assert.equal(g.result,null)
  assert.ok(act(g,1,'discard',0))
  assert.equal(g.turn,2)
  assert.equal(g.result,null)
  assert.equal(g.players[2].hand.at(-1),7)
  const chain = drawFlower([...six],[],[9,40])
  decide(chain,'reveal')
  assert.equal(chain.players[1].flowers.length,8)
  assert.equal(chain.replacements.flowers,2)
  assert.equal(chain.replacements.kongs,0)
  assert.deepEqual(score(undefined,chain).payments,[]) // Already holds all seasons.
  assert.deepEqual(chain.wall,[])
})

test('一台花 collects 5 each, 一台草 collects 1 each and mixed or hidden sets pay nothing', () => {
  for (const [set,reason,amount] of [[[34,35,36,37],'seasons',5],[[38,39,40,41],'flowers',1]]) {
    const [first,...others] = set
    const game = deal(2,1,{wall:[first,...Array(80).fill(3),...others]})
    const out = score(undefined,game)
    assert.deepEqual(out.ledger.settled,[-amount,-amount,3*amount,-amount])
    assert.deepEqual(out.payments,[0,1,3].map(from => ({from,to:2,reason,amount})))
    assert.deepEqual(out.ledger.pulls,[])
    assert.deepEqual(score(undefined,game),out)
  }
  const mixed = drawFlower([34,35,36],[])
  assert.deepEqual(score(undefined,mixed).payments,[])
  const choice = drawFlower([34,35,36,38,39,40],[])
  const hidden = structuredClone(choice)
  decide(hidden,'hide')
  assert.deepEqual(score(undefined,hidden).payments,[])
  decide(choice,'reveal')
  assert.deepEqual(score(undefined,choice).totals,[-1,3,-1,-1])
})

test('一台草 then 一台花 pays twice, 一台花 then 一台草 pays only once in the same replacement chain', () => {
  for (const grassFirst of [true,false]) {
    // The seventh flower needs a reveal decision. The eighth follows automatically.
    const lastTwo = grassFirst ? [41,37] : [37,41]
    const wall = [34,...Array(80).fill(3),...lastTwo.reverse(),40,39,38,36,35]
    const game = deal(0,1,{wall})
    assert.deepEqual(options(game),['reveal','hide'])
    assert.deepEqual(score(undefined,game).payments,[])
    decide(game,'reveal')
    assert.equal(game.players[0].flowers.length,8)
    const result = score(undefined,game)
    const expected = grassFirst ? [['flowers',1],['seasons',5]] : [['seasons',5]]
    assert.deepEqual(result.payments,expected.flatMap(([reason,amount]) =>
      [1,2,3].map(from => ({from,to:0,reason,amount}))))
    assert.deepEqual(result.totals,grassFirst ? [18,-6,-6,-6] : [15,-5,-5,-5])
    assert.deepEqual(score(undefined,JSON.parse(JSON.stringify(game))),result)
  }
})

test('one seat completing 一台花 does not block another seat collecting 一台草', () => {
  const wall = [34,38,...Array(80).fill(3),41,40,39,3,37,36,35]
  const game = deal(0,1,{wall})
  assert.deepEqual(game.transfers,[{type:'seasons',to:0},{type:'flowers',to:1}])
  assert.deepEqual(score(undefined,game).totals,[14,-2,-6,-6])
})

test('the opening deal can pause, resume and finish a steal without skipping seats or duplicating tiles', () => {
  const regular = Array.from({length:136},(_,i)=>Math.floor(i/4))
  const wall = [34,40,regular.shift(),regular.shift(),41,...regular,39,38,37,36,35]
  const g = deal(0,1,{wall})
  assert.deepEqual(score(undefined,g).totals,[15,-5,-5,-5])
  assert.equal(g.turn,1)
  assert.deepEqual(options(g),['reveal','hide'])
  const hidden = structuredClone(g)
  decide(hidden,'hide')
  decide(hidden,'reveal')
  assert.equal(hidden.result,null)
  assert.equal(hidden.players[1].dead,true)
  assert.deepEqual(hidden.players.map(p=>p.hand.length),[17,16,16,16])
  decide(g,'reveal')
  assert.equal(g.turn,0)
  decide(g,'sevenRob')
  assert.deepEqual(g.result,{type:'win',winner:0,from:1,flower:'sevenRob'})
  assert.deepEqual(score(undefined,g).ledger.settled,[15,-5,-5,-5])
  assert.deepEqual(g.players.map(p=>p.hand.length),[17,16,16,16])
  for (const game of [g,hidden]) {
    const all = [...game.wall,...game.players.flatMap(p=>[...p.hand,...p.flowers])]
    assert.deepEqual(Array.from({length:42},(_,i)=>all.filter(t=>t===i).length),[...Array(34).fill(4),...Array(8).fill(1)])
  }
})

test('the host can disable 一搶七 independently of scoring values for the next deal', async () => {
  const {code,token} = await command({action:'create',name:'A'})
  const send = (action,extra={}) => command({code,token,action,...extra})
  const guest = await send('join',{name:'B'})
  await send('join',{name:'C'})
  await send('join',{name:'D'})
  const config = {custom:false,values:{},version:4,oneRob:false}
  assert.ok((await send('settings',{...config,token:guest.token})).error)
  assert.equal((await send('settings',{...config,oneRob:'false'})).error,'invalid')
  await send('settings',config)
  assert.equal((await send('read',{token:guest.token})).settings.oneRob,false)
  await send('start',{version:5})
  assert.equal(JSON.parse(await read(code)).game.oneRob,false)
  assert.ok((await send('settings',{...config,version:6,oneRob:true})).error)
})
