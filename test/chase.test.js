import test from 'node:test'
import assert from 'node:assert/strict'
import { botMove } from '../lib/bots.js'
import { choices, deal, play, tableView } from '../lib/game.js'
import { command } from '../lib/rooms.js'
import { emptyLedger, score } from '../lib/score.js'
import { read, save } from '../lib/store.js'

function act(g,action,index) {
  assert.ok(play(g,g.turn,{action,index,number:g.number,move:g.move}))
}

// Each letter describes the matching tile for one of the three followers.
// D = drawn, H = held. The opening tile is always drawn in this fixture.
function setup(tile,source,first=0) {
  const g = deal(first,7,{wall:Array(80).fill(3)})
  const other = tile === 33 ? 32 : 33
  const filler = tile === 28 ? 29 : 28
  g.wall = []
  for (let i=0;i<4;i++) {
    const p = g.players[(first+i)%4]
    p.hand = [other]
    if (!i || source[i-1] === 'H') p.hand.push(tile)
    if (i) g.wall.push(source[i-1] === 'D' ? tile : filler)
  }
  g.wall.push(filler)
  return g
}

function follow(g,count=4) {
  const tile = g.players[g.turn].hand.at(-1)
  for (let i=0;i<count;i++) act(g,'discard',g.players[g.turn].hand.indexOf(tile))
  return g
}

function balanced(outcome) {
  assert.equal(outcome.totals.reduce((sum,n)=>sum+n,outcome.ledger.jackpot),0)
}

test('all 34 faces and all follower combinations use the opening base and double only fresh follows', () => {
  for (let tile=0;tile<34;tile++) {
    const base = [0,8,9,17,18,26,27,28,29,30,31,32,33].includes(tile) ? 5 : 15
    for (const source of ['HHH','DHH','HDH','HHD','DDH','DHD','HDD','DDD']) {
      const g = follow(setup(tile,source,2))
      const freshFollows = [...source].filter(s=>s==='D').length
      const amount = base * 2 ** freshFollows
      assert.deepEqual(g.transfers,[{type:'chase',tile,from:2,amount}])
      assert.equal(g.chase,undefined)
      const outcome = score(undefined,g)
      assert.deepEqual(outcome.totals,[0,0,-amount,0])
      assert.equal(outcome.ledger.jackpot,amount)
      assert.deepEqual(outcome.ledger.pulls,[])
      balanced(outcome)
    }
  }
})

test('a held copy and an identical new draw use the actual discard index', () => {
  for (const index of [1,2]) {
    const g = setup(6,'HDH')
    g.wall[0] = 6
    g.wall[1] = 28
    act(g,'discard',1)
    assert.deepEqual(g.players[1].hand,[33,6,6])
    act(g,'discard',index)
    assert.equal(g.chase.amount,index === 1 ? 15 : 30)
    assert.equal(g.chase.count,2)
  }
})

test('a held opener starts at the base and breaking a pair of matches costs nothing', () => {
  const g = setup(6,'DHD')
  g.players[0].hand.reverse()
  act(g,'discard',0)
  assert.equal(g.chase.amount,15)
  act(g,'discard',1)
  assert.equal(g.chase.amount,30)
  act(g,'discard',0)
  assert.deepEqual(g.chase,{first:2,tile:33,count:1,amount:5})
  assert.equal(score(undefined,g).ledger.jackpot,0)
})

test('#31 a miss docks the fourth seat the live stake even if they held a match', () => {
  for (const [tile,source,amount] of [[6,'HDH',30],[6,'HDD',30],[6,'DDH',60],[6,'HHH',15],[0,'DHH',10],[30,'HHH',5]]) {
    const g = setup(tile,source)
    if (source.endsWith('D')) g.wall[2] = 28 // No match in hand or on the draw.
    follow(g,3)
    assert.equal(g.chase.amount,amount)
    act(g,'discard',0)
    assert.deepEqual(g.transfers,[{type:'miss',from:3,tile,amount}])
    assert.deepEqual(g.chase,{first:3,tile:33,count:1,amount:5})
    const out = score(undefined,g)
    assert.equal(out.ledger.jackpot,amount)
    assert.deepEqual(out.ledger.settled,[0,0,0,-amount])
    assert.deepEqual(out.totals,out.ledger.settled)
    assert.deepEqual(score(undefined,g),out)
    balanced(out)
  }
})

test('a claim interrupts the chase, and the discard after a pung starts a new one', () => {
  const g = setup(6,'HHH')
  g.players[2].hand = [6,6,29]
  g.players[3].hand = [30]
  act(g,'discard',1)
  const index = choices(g,2).findIndex(o=>o.type==='pung')
  assert.ok(play(g,2,{action:'choose',index,number:g.number,move:g.move}))
  assert.equal(g.chase,undefined)
  assert.equal(g.drawn,false)
  act(g,'discard',0)
  assert.deepEqual(g.chase,{first:2,tile:29,count:1,amount:5})
  assert.equal(score(undefined,g).ledger.jackpot,0)
})

test('passing a chow preserves the chase, taking it breaks the chase', () => {
  for (const choice of ['pass','chow']) {
    const g = setup(6,'HHH')
    g.players[1].hand = [4,5,6]
    act(g,'discard',1)
    const index = choices(g,1).findIndex(o=>o.type===choice)
    assert.ok(play(g,1,{action:'choose',index,number:g.number,move:g.move}))
    act(g,'discard',g.players[1].hand.indexOf(6))
    assert.equal(g.chase.count,choice === 'pass' ? 2 : 1)
    assert.equal(g.chase.amount,15)
  }
})

test('flowers cannot chase, a fresh replacement doubles and no fourth turn costs nothing', () => {
  const g = setup(0,'HHD')
  g.wall = [28,28,34,0]
  follow(g)
  assert.deepEqual(g.players[3].flowers,[34])
  assert.equal(score(undefined,g).ledger.jackpot,10)
  const h = setup(0,'HHD')
  h.wall = [28,28,34]
  follow(h,3)
  assert.equal(h.result.type,'draw')
  assert.equal(score(undefined,h).ledger.jackpot,0)
})

test('七萬 held, drawn, drawn deposits 60 once and leaves 拉數 intact until a win', () => {
  const g = follow(setup(6,'HDD'))
  const previous = {...emptyLedger(),pulls:[{from:0,to:1,amount:10,count:1}]}
  const snapshot = structuredClone(previous)
  const live = score(previous,g)
  assert.deepEqual(live.ledger.settled,[-60,0,0,0])
  assert.deepEqual(live.ledger.pulls,previous.pulls)
  assert.equal(live.ledger.jackpot,60)
  assert.deepEqual(score(previous,g),live)
  assert.deepEqual(previous,snapshot)
  const win = {...g,result:{type:'win',winner:1,from:1},awards:{}}
  const paid = score(previous,win)
  assert.equal(paid.ledger.jackpot,0)
  assert.deepEqual(paid.totals,[-80,90,-5,-5])
  assert.deepEqual(paid.ledger.pulls[0],{from:0,to:1,amount:20,count:2})
  assert.deepEqual(paid.payments.map(p=>p.reason),['chase','jackpot'])
  const reviewed = score(previous,{...win,extraFan:3,settled:true})
  assert.deepEqual(reviewed.totals,[-83,99,-8,-8])
  assert.deepEqual(reviewed.ledger.pulls,[])
  assert.equal(reviewed.payments.filter(p=>p.reason==='jackpot').length,1)
  for (const out of [live,paid,reviewed]) balanced(out)
})

test('a missed chase on 一炮雙響 costs the full 60 once and leaves the repeat and reversal independent', () => {
  const g = follow(setup(6,'DDH'),3)
  // Both winners are waiting for the white dragon that North discards.
  for (const seat of [0,1]) g.players[seat].hand = [0,1,2,9,10,11,12,13,14,15,16,17,18,19,20,33]
  act(g,'discard',0)
  for (const seat of [1,0]) {
    const index = choices(g,seat).findIndex(o=>o.type==='win')
    assert.ok(play(g,seat,{action:'choose',index,number:g.number,move:g.move}))
  }
  assert.deepEqual(g.result.winners,[0,1])
  const previous = {settled:[0,0,0,0],pulls:[
    {from:3,to:0,count:1,amount:11},
    {from:1,to:3,count:1,amount:9},
  ]}
  const out = score(previous,{...g,awards:{}})
  assert.deepEqual(out.payments,[
    {from:3,to:null,tile:6,amount:60,reason:'miss'},
    {from:1,to:3,count:1,amount:4,reason:'half'},
  ])
  assert.deepEqual(out.ledger.pulls,[
    {from:3,to:0,count:2,amount:22},
    {from:3,to:1,count:1,amount:5},
  ])
  assert.equal(out.ledger.jackpot,60)
  assert.deepEqual(out.totals,[22,1,0,-83])
  balanced(out)
})

test('a missed chase can open a second chase before a replacement draw wins both deposits', () => {
  const g = setup(6,'DDH')
  g.wall = [6,6,30,28,28,28,34,30]
  follow(g,3)
  g.players[3].hand = [33,0,1,2,4,5,6,9,10,11,12,13,14,18,19,20,30]
  for (let i=0;i<4;i++) act(g,'discard',0)
  assert.deepEqual(g.players[3].flowers,[34])
  assert.equal(score(undefined,g).ledger.jackpot,65)
  act(g,'choose',choices(g,3).findIndex(o=>o.type==='win'))
  const out = score(undefined,g)
  assert.deepEqual(out.payments.map(p=>[p.reason,p.amount]),[['miss',60],['chase',5],['jackpot',65]])
  assert.equal(out.ledger.jackpot,0)
  balanced(out)
})

test('pot accumulates through draws, discard wins, multiple winners and flower steals until a self-draw', () => {
  let ledger = emptyLedger()
  for (const result of [
    {type:'draw'}, {type:'win',winner:2,from:3}, {type:'win',winner:1,from:2,rob:true},
    {type:'win',winner:0,winners:[0,1],from:2}, {type:'win',winner:2,from:0,flower:'sevenRob'},
  ]) {
    const g = follow(setup(27,'HHH'))
    const out = score(ledger,{...g,result,awards:{},settled:true})
    assert.equal(out.ledger.jackpot,ledger.jackpot+5)
    balanced(out)
    ledger = out.ledger
  }
  const draw = {result:{type:'win',winner:3,from:3},awards:{}}
  const win = score(ledger,draw)
  assert.equal(win.ledger.jackpot,0)
  assert.deepEqual(win.payments,[{from:null,to:3,amount:25,reason:'jackpot'}])
  assert.equal(score(win.ledger,draw).payments.length,0)
  balanced(win)
})

test('bots complete a chase when legal and still take a winning draw first', () => {
  const g = follow(setup(6,'HDD'),3)
  for (const level of ['easy','medium','hard']) {
    const move = botMove(tableView(g,3),3,level,emptyLedger(),{})
    assert.deepEqual(move,{action:'discard',index:1})
  }
  g.players[3].hand = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27,31,31]
  assert.deepEqual(botMove(tableView(g,3),3,'easy',emptyLedger(),{}),{action:'choose',index:0})
})

test('a concealed kong pays immediately alongside a saved chase and leaves pulls and hidden tiles alone', async () => {
  const {code,token} = await command({action:'create',name:'East'})
  const send = (action,extra={}) => command({code,token,action,...extra})
  const south = await send('join',{name:'South'})
  await send('join',{name:'West'})
  await send('join',{name:'North'})
  const raw = await read(code)
  const room = JSON.parse(raw)
  const game = room.game = deal(0,5,{wall:Array(80).fill(3)})
  // A saved hand from before immediate collections were introduced.
  delete game.transfers
  game.chases = [{type:'miss',tile:6,from:3,amount:5}]
  game.players[0].hand = [1,1,1,1,6]
  game.players[0].flowers = [34,35,36]
  game.wall = [3,4,37]
  room.ledger = {...emptyLedger(),pulls:[{from:1,to:0,amount:11,count:1}]}
  assert.ok(await save(code,raw,room))
  const kong = {number:5,move:0,index:0}
  const {score:out} = await send('choose',kong)
  assert.equal(out.ledger.jackpot,5)
  assert.deepEqual(out.ledger.settled,[30,-10,-10,-15])
  assert.deepEqual(out.ledger.pulls,room.ledger.pulls)
  assert.deepEqual(out.payments.slice(1,4),[1,2,3].map(from => ({from,to:0,amount:5,reason:'concealed'})))
  assert.deepEqual(out.payments.slice(4),[1,2,3].map(from => ({from,to:0,amount:5,reason:'seasons'})))
  assert.equal((await send('choose',kong)).error,'stale')
  const other = await send('read',{token:south.token})
  assert.deepEqual(other.score,out)
  assert.deepEqual(other.game.players[0].melds,[{type:'concealed'}])
  assert.deepEqual(other.game.transfers[1],{type:'concealed',to:0})
  balanced(out)
})

test('racing Ding polls charge the opener once and redeal carries the pot', async t => {
  t.mock.timers.enable({apis:['Date'],now:10000})
  const {code,token} = await command({action:'create',name:'East'})
  const send = (action,extra={}) => command({code,token,action,...extra})
  const south = await send('join',{name:'South'})
  const west = await send('join',{name:'West'})
  await send('join',{name:'North'})
  const raw = await read(code)
  const room = JSON.parse(raw)
  const game = room.game = follow(setup(6,'HDD'),2)
  game.wall = [6]
  game.players[3].ding = true
  room.ledger = emptyLedger()
  assert.ok(await save(code,raw,room))
  const next = await send('discard',{token:west.token,number:game.number,move:game.move,index:1})
  assert.equal(next.game.chase.count,3)
  t.mock.timers.tick(800)
  const [a,b] = await Promise.all([send('read'),send('read',{token:south.token})])
  assert.deepEqual(a.score,b.score)
  assert.equal(a.version,next.version+1)
  assert.equal(a.game.result.type,'draw')
  assert.equal(a.score.ledger.jackpot,60)
  assert.equal((await send('read')).score.ledger.jackpot,60)
  const fresh = await send('start',{version:a.version})
  assert.equal(fresh.score.ledger.jackpot,60)
  // The opening deal itself can already pay out a flower quartet.
  assert.deepEqual(JSON.parse(await read(code)).ledger,a.score.ledger)
  assert.ok(fresh.score.payments.every(p => ['flowers','seasons'].includes(p.reason)))
  balanced(fresh.score)
  assert.equal(fresh.game.chase,undefined)
})
