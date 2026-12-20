import assert from 'node:assert/strict'
import test from 'node:test'
import { exchangeModes, normalizeExchangeMode, rollExchange } from '../lib/exchange.js'
import { botMove } from '../lib/bots.js'
import { choices, deal, play, tableView } from '../lib/game.js'
import { command } from '../lib/rooms.js'
import { read, save } from '../lib/store.js'
import { tableCues } from '../public/sounds.js'
import { diceRoll, exchangePanel } from '../public/exchange.js'

const orderedWall = () => Array.from({length:144},(_,i) => i < 136 ? Math.floor(i/4) : i-102)
const send = (g,seat,indices) => play(g,seat,{action:'exchange',number:g.number,move:g.move,indices})
const collect = (g,seat,indices,move=g.move) => play(g,seat,{action:'collect',number:g.number,move,indices})
const decide = (g,seat,again,move=g.move) => play(g,seat,{action:'exchangeDecision',number:g.number,move,again})
const allTiles = g => [...g.wall,...g.players.flatMap(p=>[...p.hand,...p.flowers]),
  ...(g.exchange?.stacks?.flat() ?? [])].sort((a,b)=>a-b)
const faces = frame => [...frame.html.matchAll(/data-value="(\d)"/g)].map(m => Number(m[1]))
function roll(mode, ...values) {
  const result = rollExchange(mode,()=>{
    assert.ok(values.length)
    return values.shift()
  })
  assert.equal(values.length,0)
  return result
}

test('red and white count from the sender and totals of 5 or 9 reroll every die', () => {
  const directions = {2:1,3:2,4:3,6:1,7:2,8:3,10:1,11:2,12:3}
  for (let red=1;red<=6;red++) for (let white=1;white<=6;white++) {
    const {offset,count,blue} = directions[red+white]
      ? roll('dice',3,red,white)
      : roll('dice',4,red,white,3,1,1)
    assert.equal(offset,directions[red+white] ?? 1)
    assert.equal(count,3)
    assert.equal(blue,3)
  }
  for (let n=3;n<=6;n++) {
    const dice = roll('dice',1,1,1,2,3,4,6,1,4,5,6,3,n,6,6)
    assert.deepEqual([dice.blue,dice.count,dice.red,dice.white,dice.offset],[n,n,6,6,3])
    assert.deepEqual(dice.rerolls,[[1,1,1],[3,4,2],[1,4,6],[6,3,5]])
  }
})

test('blue 1 and 2 repeat all three dice even with valid directions', () => {
  for (const blue of [1,2]) for (let red=1;red<=6;red++) for (let white=1;white<=6;white++) {
    const info = roll('dice',blue,red,white,4,2,2)
    assert.deepEqual(info.rerolls,[[red,white,blue]])
    const first = diceRoll(info,0)
    const next = diceRoll(info,first.remaining)
    assert.deepEqual(faces(first),[red,white,blue])
    assert.deepEqual(faces(next),[2,2,4])
    if (![5,9].includes(red+white)) assert.equal(next.lowBlue,blue)
    assert.equal(info.count,4)
    assert.equal(info.offset,3)
  }
})

test('the animation shows all three dice on each throw and only the final blue count is accepted', () => {
  const g = deal(0,1,{exchangeMode:'dice',wall:orderedWall()})
  g.exchange = roll('dice',2,1,4,5,6,3,3,4,4)
  const info = tableView(g,0).exchange
  const first = diceRoll(info,0)
  assert.deepEqual(faces(first),[1,4,2])
  assert.equal(info.count,3)
  assert.equal(send(g,1,[0,1]),false)
  assert.equal(send(g,1,[0,1,2,3,4]),false)
  assert.ok(send(g,1,[0,1,2]))
  const poll = tableView(g,0).exchange
  const midway = diceRoll(poll,800)
  assert.deepEqual(faces(midway),faces(first))
  assert.equal(midway.remaining,first.remaining-800)
  const next = diceRoll(poll,first.remaining)
  assert.equal(next.reroll,5)
  assert.deepEqual(faces(next),[6,3,5])
  const last = diceRoll(poll,first.remaining+next.remaining)
  assert.equal(last.reroll,9)
  assert.deepEqual(faces(last),[4,4,3])
  assert.equal(diceRoll(poll,first.remaining+next.remaining+last.remaining),undefined)
})

test('fixed mode rolls one die, and legacy single settings use the same rules', () => {
  assert.deepEqual(exchangeModes,['off','fixed','dice'])
  assert.equal(normalizeExchangeMode('single'),'fixed')
  for (let face=1;face<=6;face++) {
    const fixed = roll('fixed',face)
    assert.deepEqual(roll('single',face),fixed)
    assert.equal(fixed.white,null)
    assert.equal(fixed.blue,null)
    assert.equal(fixed.count,3)
    const frame = diceRoll(fixed,0)
    assert.deepEqual(faces(frame),[face])
    assert.equal(diceRoll(fixed,frame.remaining),undefined)
  }
})

test('a saved two-die exchange finishes using the roll already on the table', () => {
  const game = deal(0,7,{wall:orderedWall(),exchangeMode:'fixed'})
  game.exchange = {red:1,white:2,blue:null,rerolls:[],offset:2,count:3,picks:[null,null,null,null]}
  const picks = [1,4,9]
  assert.ok(send(game,0,picks))
  const restored = JSON.parse(JSON.stringify(game))
  assert.deepEqual(tableView(restored,0).exchange.selected,picks)
  for (const seat of [1,2,3]) assert.ok(send(restored,seat,picks))
  const receipt = tableView(restored,0).exchanged
  assert.deepEqual([receipt.red,receipt.white,receipt.offset],[1,2,2])
  assert.equal(receipt.received.length,3)
  assert.equal(restored.players[0].hand.length,17)
  assert.deepEqual(allTiles(restored),orderedWall())
})

function submitFixed(face, dealer) {
  const g = deal(dealer,7,{wall:orderedWall(),exchangeMode:'fixed'})
  g.exchange = roll('fixed',face)
  const opening = tableView(g,dealer)
  assert.deepEqual(faces(diceRoll(opening.exchange,0)),[face])
  assert.equal(opening.exchange.count,3)
  assert.equal(collect(g,dealer,[0,0,0]),false)
  for (const i of [3,1,0,2]) {
    assert.ok(send(g,i,[3*i,3*i+1,3*i+2]))
  }
  assert.equal(g.move,1)
  return g
}

test('single die receives three from 上家 on 2/4 and from 下家 on 3/5, with no rerolls', () => {
  for (const face of [2,3,4,5]) {
    const g = submitFixed(face,2)
    assert.equal(g.exchange,undefined)
    assert.equal(g.turn,2)
    assert.equal(g.drawn,true)
    for (let i=0;i<4;i++) {
      const source = (i+([2,4].includes(face) ? 3 : 1))%4
      const view = tableView(g,i)
      const incoming = [3*source,3*source+1,3*source+2]
      assert.deepEqual(view.exchanged.received,incoming)
      assert.deepEqual(view.exchanged.sent,[3*i,3*i+1,3*i+2])
      assert.ok(incoming.every(tile=>view.players[i].hand.filter(v=>v===tile).length===2))
      assert.equal(view.players[i].count,i===2 ? 17 : 16)
    }
    assert.deepEqual(allTiles(g),orderedWall())
  }
})

test('single die 1/6 starts with the dealer, takes one tile per opponent and keeps all faces private', () => {
  for (const face of [1,6]) for (const dealer of [0,1,2,3]) {
    const g = submitFixed(face,dealer)
    const stacks = Array.from({length:4},(_,i)=>[3*i,3*i+1,3*i+2])
    const received = []
    assert.deepEqual(g.players.map(p=>p.hand.length),[13,13,13,13])
    assert.deepEqual(allTiles(g),orderedWall())
    for (let turn=0;turn<4;turn++) {
      const seat = (dealer+turn)%4
      const from = [(seat+3)%4,(seat+2)%4,(seat+1)%4]
      assert.equal(g.turn,seat)
      assert.equal(g.drawn,false)
      assert.equal(g.move,1+turn)
      assert.equal(g.wall.length,80)
      const view = tableView(g,seat)
      const other = tableView(g,from[0])
      assert.deepEqual(view.exchange.stacks,from.map(i=>({seat:i,count:stacks[i].length})))
      assert.equal(view.exchange.sent,undefined)
      assert.equal(view.exchange.received,undefined)
      assert.deepEqual(view.exchange,other.exchange)
      assert.equal(other.players[seat].hand,null)
      assert.deepEqual(tableCues(undefined,view,seat),['turn'])
      assert.deepEqual(tableCues(undefined,other,from[0]),[])
      const choices = from.map((i,j)=>j%stacks[i].length)
      received[seat] = from.map((i,j)=>stacks[i].splice(choices[j],1)[0])
      assert.ok(collect(g,seat,choices))
      assert.equal(collect(g,seat,choices,1+turn),false)
      assert.deepEqual(allTiles(g),orderedWall())
    }
    assert.equal(g.exchange,undefined)
    assert.equal(g.turn,dealer)
    assert.equal(g.move,5)
    assert.equal(g.wall.length,79)
    assert.equal(g.drawn,true)
    assert.equal(g.discardCount,0)
    for (let seat=0;seat<4;seat++) {
      const view=tableView(g,seat)
      assert.deepEqual(view.exchanged.received,received[seat])
      assert.deepEqual(view.exchanged.sources,received[seat].map(t=>Math.floor(t/3)))
      assert.equal(new Set(view.exchanged.sources).size,3)
      assert.ok(!view.exchanged.sources.includes(seat))
      assert.deepEqual(view.exchanged.sent,[3*seat,3*seat+1,3*seat+2])
      assert.equal(view.players[seat].count,seat===dealer ? 17 : 16)
      assert.ok(received[seat].every(tile=>view.players[seat].hand.filter(v=>v===tile).length===2))
    }
  }
})

test('invalid, stale and out-of-turn stack picks cannot partially take tiles', () => {
  const g=submitFixed(6,1)
  assert.ok(collect(g,1,[1,1,1]))
  const before = structuredClone(g)
  for (const invalid of [null,{},[0,0],[0,0,0,0],[0,,0],[0,-1,0],[0,0,2],[0,'1',1],[0,0,.5]]) {
    assert.equal(collect(g,2,invalid),false)
  }
  assert.equal(collect(g,2,[0,0,0],1),false)
  assert.equal(collect(g,3,[0,0,0]),false)
  assert.equal(send(g,2,[0,1,2]),false)
  assert.equal(play(g,2,{action:'discard',index:1,move:g.move,number:g.number}),false)
  assert.deepEqual(g,before)
})

test('all recipients and counts use simultaneous private selections before East draws', () => {
  for (const offset of [1,2,3]) for (let n=3;n<=6;n++) {
    const g = deal(2,7,{wall:orderedWall(),exchangeMode:'dice'})
    assert.equal(g.drawn,false)
    assert.equal(g.wall.length,80)
    g.exchange = roll('dice',n,1,offset)
    const hands = g.players.map(p=>p.hand.slice())
    const slots = hands.map((_,i)=>Array.from({length:n},(_,j)=>i+j))
    const outgoing = hands.map((hand,i)=>slots[i].map(k=>hand[k]))
    const initial = tableView(g,0)
    assert.deepEqual(tableCues(null,initial,0),['turn'])
    assert.equal(initial.exchange.offset,offset)
    for (const i of [1,3,0]) {
      assert.ok(send(g,i,slots[i]))
      assert.deepEqual(g.players.map(p=>p.hand),hands)
      assert.equal(g.move,0)
      assert.equal(send(g,i,slots[i]),false)
      const view = tableView(g,2)
      assert.deepEqual(view.dingOptions,[])
      assert.deepEqual(view.options,[])
      assert.equal(view.players[i].hand,null)
      assert.equal(view.exchange.ready[i],true)
      assert.equal(view.exchange.selected,null)
      assert.equal(view.exchange.picks,undefined)
      assert.deepEqual(tableView(g,i).exchange.selected,slots[i])
    }
    assert.ok(send(g,2,slots[2]))
    if (n <= 4) {
      assert.equal(g.exchange.deciding,true)
      assert.equal(g.wall.length,80)
      assert.ok(decide(g,2,false))
    }
    assert.equal(g.exchange,undefined)
    assert.equal(g.turn,2)
    assert.equal(g.drawn,true)
    assert.equal(g.move,n <= 4 ? 2 : 1)
    assert.equal(decide(g,2,true),false)
    assert.equal(g.discardCount,0)
    assert.equal(g.chase,undefined)
    assert.equal(g.wall.length,79)
    for (let i=0;i<4;i++) {
      const incoming = outgoing[(i-offset+4)%4]
      const expected = hands[i].filter((_,j)=>!slots[i].includes(j)).concat(incoming).sort((a,b)=>a-b)
      if (i===2) expected.push(16)
      assert.deepEqual(g.players[i].hand,expected)
      const view = tableView(g,i)
      assert.equal(view.exchange,undefined)
      assert.deepEqual(view.exchanged.received,incoming)
      assert.deepEqual(view.exchanged.sent,outgoing[i])
      assert.equal(view.players[(i+1)%4].hand,null)
      assert.equal(send(g,i,slots[i]),false)
    }
    assert.deepEqual(allTiles(g),orderedWall())
  }
})

test('only the dealer can repeat a 3 or 4 once, in the original direction, before drawing', () => {
  for (const count of [3,4]) for (const offset of [1,2,3]) {
    const g = deal(2,7,{wall:orderedWall(),exchangeMode:'dice'})
    g.exchange = roll('dice',count,1,offset)
    const slots = Array.from({length:count},(_,i)=>i)
    for (const seat of [1,2,3,0]) assert.ok(send(g,seat,slots))
    assert.equal(g.move,1)
    assert.equal(g.drawn,false)
    const first = g.players.map((_,i)=>tableView(g,i).exchanged)
    const pending = tableView(g,2)
    assert.equal(pending.exchange.deciding,true)
    assert.deepEqual(tableCues(null,pending,2),['turn'])
    assert.deepEqual(tableCues(null,tableView(g,0),0),[])
    const before = structuredClone(g)
    for (const seat of [0,1,3]) assert.equal(decide(g,seat,true),false)
    for (const bad of ['yes',undefined,1,null]) assert.equal(decide(g,2,bad),false)
    assert.equal(decide(g,2,true,0),false)
    assert.equal(send(g,2,slots),false)
    assert.equal(play(g,2,{action:'discard',index:0,number:7,move:1}),false)
    assert.deepEqual(g,before)
    assert.ok(decide(g,2,true))
    assert.equal(decide(g,2,true),false)
    assert.equal(g.move,2)
    assert.equal(g.wall.length,80)
    const repeat = tableView(g,0).exchange
    assert.deepEqual([repeat.red,repeat.white,repeat.blue,repeat.offset,repeat.count,repeat.round],
      [1,offset,count,offset,count,2])
    assert.deepEqual(repeat.ready,[false,false,false,false])
    assert.equal(send(g,0,slots.slice(1)),false)
    assert.equal(play(g,0,{action:'exchange',indices:slots,move:0,number:7}),false)
    const sends = g.players.map((p,i)=>slots.map(j=>p.hand[j+i+4]))
    for (const i of [2,0,3,1]) {
      const indices = slots.map(j=>j+i+4)
      assert.ok(send(g,i,indices))
      if (i === 1) break
      const view = tableView(JSON.parse(JSON.stringify(g)),i)
      assert.deepEqual(view.exchange.selected,indices)
      assert.deepEqual(view.exchanged,first[i])
      assert.equal(tableView(g,1).exchange.selected,null)
      assert.equal(g.wall.length,80)
    }
    assert.equal(g.move,3)
    assert.equal(g.exchange,undefined)
    assert.equal(decide(g,2,true),false)
    assert.equal(send(g,0,slots),false)
    assert.equal(g.wall.length,79)
    assert.equal(g.drawn,true)
    assert.equal(g.turn,2)
    assert.deepEqual(g.players.map(p=>p.hand.length),[16,16,17,16])
    assert.deepEqual(allTiles(g),orderedWall())
    for (let i=0;i<4;i++) {
      const info = tableView(g,i).exchanged
      assert.deepEqual(info.first,{sent:first[i].sent,received:first[i].received})
      assert.deepEqual(info.sent,sends[i])
      assert.deepEqual(info.received,sends[(i+4-offset)%4])
      const html = exchangePanel(info,i,String,en=>en,tiles=>tiles.join(','),true)
      assert.match(html,/First swap[\s\S]+Second swap/)
    }
  }
})

test('reject wrong counts, duplicate slots, flowers, stale moves and normal plays during exchange', () => {
  const g = deal(0,5,{exchangeMode:'fixed',wall:orderedWall()})
  g.players[0].hand[0] = 34
  const before = structuredClone(g)
  for (const invalid of [null,1,'123',{},[1,2],[1,2,3,4],[1,2,2],[1,2,0],[1,2,16],[1,2,-1],[1,2,3.1],[1,2,'3'],[1,,3]]) {
    assert.equal(send(g,0,invalid),false)
  }
  for (const action of ['discard','ding','choose']) {
    assert.equal(play(g,0,{action,index:1,number:5,move:0}),false)
  }
  for (const [number,move] of [[4,0],[5,1]]) {
    assert.equal(play(g,0,{action:'exchange',indices:[1,2,3],number,move}),false)
  }
  assert.deepEqual(g,before)
  g.players[0].hand[2] = g.players[0].hand[1]
  assert.ok(send(g,0,[1,2,3]))
})

test('exchange waits for opening flower choices, preserves hidden flowers and skips an opening win', () => {
  function start(){
    const wall=orderedWall()
    for (let i=0;i<6;i++) [wall[i*4],wall[136+i]]=[wall[136+i],wall[i*4]]
    ;[wall[21],wall[142]]=[wall[142],wall[21]]
    // Keep regular tiles at the tail for replacements.
    ;[wall[143],wall[100]]=[wall[100],wall[143]]
    return deal(0,8,{exchangeMode:'fixed',wall})
  }
  const g = start()
  assert.equal(g.exchange,undefined)
  assert.equal(g.turn,1)
  assert.ok(play(g,1,{action:'choose',index:choices(g,1).findIndex(o=>o.type==='hide'),number:8,move:g.move}))
  assert.ok(g.exchange)
  g.exchange = roll('fixed',2)
  assert.equal(g.players[1].hand.at(-1),40)
  for(const [i,level] of ['easy','medium','hard','medium'].entries()){
    const view = tableView(g,i)
    const decision = botMove(view,i,level)
    assert.equal(decision.action,'exchange')
    assert.ok(play(g,i,{...decision,number:8,move:g.move}))
  }
  assert.equal(g.players[1].hand.at(-1),40)
  assert.deepEqual(allTiles(g),orderedWall())
  const win = start()
  const index = choices(win,1).findIndex(o=>o.type==='reveal')
  // The next flower gives the six-holder a winning seven-to-one split.
  ;[win.wall[2],win.wall[78]]=[win.wall[78],win.wall[2]]
  assert.ok(play(win,1,{action:'choose',index,number:8,move:win.move}))
  assert.equal(win.turn,0)
  const steal = choices(win,0).findIndex(o=>o.type==='sevenRob')
  assert.ok(play(win,0,{action:'choose',index:steal,number:8,move:win.move}))
  assert.equal(win.result.flower,'sevenRob')
  assert.equal(win.exchange,undefined)
  assert.deepEqual(allTiles(win),orderedWall())
})

async function roomWithSeats(bots=false) {
  const host = await command({action:'create',name:'East'})
  const tokens = [host.token]
  const send = (seat,action,extra={}) => command({code:host.code,token:tokens[seat],action,...extra})
  for(let i=1;i<4;i++){
    if (bots) await send(0,'bot',{version:i,target:i,level:['easy','medium','hard'][i-1]})
    else tokens.push((await command({action:'join',code:host.code,name:'guest'+i})).token)
  }
  return {send,code:host.code}
}

test('host settings, concurrent confirmations, reconnect, duplicate submission and next deal',async()=>{
  const {send,code} = await roomWithSeats()
  const settings={version:4,custom:false,values:{},missingWithHonors:true,exchangeMode:'fixed'}
  assert.ok((await send(1,'settings',settings)).error)
  for (const bad of [{exchangeMode:'all'},{exchangeMode:false},{exchangeMode:null},{missingWithHonors:'false'}]) {
    assert.equal((await send(0,'settings',{...settings,...bad})).error,'invalid')
  }
  await send(0,'settings',settings)
  assert.equal((await send(2,'read')).settings.exchangeMode,'fixed')
  const initial=await send(0,'start',{version:5})
  assert.equal(initial.game.missingWithHonors,true)
  assert.equal(initial.game.exchange.white,null)
  const beforePicks = await read(code)
  const fixedDirectionRoom = JSON.parse(beforePicks)
  fixedDirectionRoom.game.exchange = roll('fixed',2)
  assert.ok(await save(code,beforePicks,fixedDirectionRoom))
  assert.ok((await send(0,'settings',{...settings,version:6})).error)
  const move={number:initial.game.number,move:0,indices:[1,4,9]}
  await Promise.all([0,2,3].map(i=>send(i,'exchange',move)))
  const back=await send(0,'read')
  assert.deepEqual(back.game.exchange.selected,move.indices)
  assert.deepEqual(back.game.exchange.ready,[true,false,true,true])
  assert.equal((await send(1,'read')).game.exchange.selected,null)
  const replies=await Promise.all([send(1,'exchange',move),send(1,'exchange',move)])
  assert.equal(replies.filter(r=>r.error==='stale').length,1)
  const after=await send(0,'read')
  assert.equal(after.version,initial.version+4)
  assert.equal(after.game.players[0].count,17)
  assert.equal(after.game.exchanged.received.length,3)
  const raw=await read(code)
  const room=JSON.parse(raw)
  assert.deepEqual(allTiles(room.game),orderedWall())
  room.game.result={type:'draw'}
  assert.ok(await save(code,raw,room))
  const changed=await send(0,'settings',{...settings,version:after.version,missingWithHonors:false,exchangeMode:'off'})
  assert.equal(changed.game.missingWithHonors,true)
  const next=await send(0,'start',{version:changed.version})
  assert.equal(next.game.missingWithHonors,false)
  assert.equal(next.game.exchange,undefined)
  assert.equal(next.game.exchanged,undefined)
  assert.equal(next.game.players[0].count,17)
})

test('the next deal uses the fixed one-die rules for saved single settings',async()=>{
  const {send,code} = await roomWithSeats()
  const raw = await read(code)
  const room = JSON.parse(raw)
  room.settings = {custom:true,values:{flower:2},exchangeMode:'single'}
  assert.ok(await save(code,raw,room))
  const lobby = await send(3,'read')
  assert.deepEqual(lobby.settings,{...room.settings,exchangeMode:'fixed'})
  const start = await send(0,'start',{version:lobby.version})
  assert.equal(start.settings.exchangeMode,'fixed')
  assert.equal(start.game.exchange.count,3)
  assert.deepEqual(faces(diceRoll(start.game.exchange,0)),[start.game.exchange.red])
  assert.deepEqual(start.handValues,{flower:2})
})

test('fixed mode resumes the current picking turn and bots pick one seat at a time',async t=>{
  t.mock.timers.enable({apis:['Date'],now:10000})
  const {send,code} = await roomWithSeats(true)
  const settings=await send(0,'settings',{version:4,custom:false,values:{},exchangeMode:'single'})
  assert.equal(settings.settings.exchangeMode,'fixed')
  const start=await send(0,'start',{version:5})
  assert.equal(start.game.exchange.white,null)
  const raw=await read(code)
  const room=JSON.parse(raw)
  room.game.exchange=roll('fixed',1)
  assert.ok(await save(code,raw,room))
  const number=start.game.number
  await send(0,'exchange',{number,move:0,indices:[0,1,2]})
  t.mock.timers.tick(800)
  const picking=await send(0,'read')
  assert.equal(picking.game.turn,0)
  assert.equal(picking.pollAfter,undefined)
  t.mock.timers.tick(5000)
  assert.deepEqual((await send(0,'read')).game,picking.game)
  const pick={number,move:1,indices:[1,2,0]}
  const replies=await Promise.all([send(0,'collect',pick),send(0,'collect',pick)])
  assert.equal(replies.filter(r=>r.error==='stale').length,1)
  for(let i=1;i<=3;i++){
    const state=await send(0,'read')
    assert.equal(state.game.turn,i)
    assert.equal(state.game.move,i+1)
    assert.ok(state.game.exchange.stacks)
    assert.equal(state.pollAfter,800)
    t.mock.timers.tick(800)
  }
  const after=await send(0,'read')
  assert.equal(after.game.players[0].count,17)
  assert.equal(after.game.exchanged.received.length,3)
  assert.equal(after.game.turn,0)
  assert.deepEqual(allTiles(JSON.parse(await read(code)).game),orderedWall())
})

test('the dealer decision survives reconnect and a duplicate cannot skip the second selection',async t=>{
  t.mock.timers.enable({apis:['Date'],now:10000})
  const {send,code}=await roomWithSeats(true)
  await send(0,'settings',{version:4,custom:false,values:{},exchangeMode:'dice'})
  const {game:{number}}=await send(0,'start',{version:5})
  const raw=await read(code)
  const state=JSON.parse(raw)
  state.game.exchange=roll('dice',4,2,1)
  assert.ok(await save(code,raw,state))
  const pick={number,move:0,indices:[0,1,2,3]}
  await send(0,'exchange',pick)
  t.mock.timers.tick(800)
  const waiting=await send(0,'read')
  assert.equal(waiting.game.exchange.deciding,true)
  assert.equal(waiting.pollAfter,undefined)
  t.mock.timers.tick(5000)
  assert.deepEqual((await send(0,'read')).game,waiting.game)
  const decide={number,move:1,again:true}
  const responses=await Promise.all([0,1].map(()=>send(0,'exchangeDecision',decide)))
  assert.equal(responses.filter(r=>r.error==='stale').length,1)
  assert.equal((await send(0,'exchange',pick)).error,'stale')
  t.mock.timers.tick(800)
  const second=await send(0,'read')
  assert.equal(second.game.exchange.round,2)
  assert.equal(second.game.exchange.offset,2)
  assert.equal(second.game.exchange.count,4)
  assert.deepEqual(second.game.exchange.ready,[false,true,true,true])
  const after=await send(0,'exchange',{...pick,move:2,indices:[4,5,6,7]})
  assert.equal(after.game.players[0].count,17)
  assert.equal(after.game.exchange,undefined)
  assert.deepEqual(after.game.exchanged.first.sent,waiting.game.exchanged.sent)
  assert.deepEqual(allTiles(JSON.parse(await read(code)).game),orderedWall())
})

test('bot dealers repeat with spare tiles and stop with a ready hand',()=>{
  const view={exchange:{deciding:true,count:4},players:[{}]}
  for (const level of ['easy','medium','hard']) {
    view.players[0].hand=[0,1,2,4,5,6,9,10,11,18,19,20,27,28,29,30]
    assert.deepEqual(botMove(view,0,level),{action:'exchangeDecision',again:true})
    view.players[0].hand=[0,1,2,4,5,6,9,10,11,18,19,20,27,27,27,31]
    assert.deepEqual(botMove(view,0,level),{action:'exchangeDecision',again:false})
  }
})

test('a bot dealer takes its decision on its own turn, even when the room host is human',async t=>{
  t.mock.timers.enable({apis:['Date'],now:10000})
  const {send,code}=await roomWithSeats(true)
  await send(0,'settings',{version:4,custom:false,values:{},exchangeMode:'dice'})
  const {game:{number}}=await send(0,'start',{version:5})
  const raw=await read(code)
  const room=JSON.parse(raw)
  room.game=deal(1,number,{wall:orderedWall(),exchangeMode:'dice'})
  room.game.exchange=roll('dice',3,1,1)
  assert.ok(await save(code,raw,room))
  await send(0,'exchange',{number,move:0,indices:[1,2,3]})
  t.mock.timers.tick(800)
  const waiting=await send(0,'read')
  assert.equal(waiting.game.exchange.deciding,true)
  assert.equal(waiting.pollAfter,800)
  assert.equal((await send(0,'exchangeDecision',{number,move:1,again:true})).error,'stale')
  t.mock.timers.tick(800)
  const {game}=await send(0,'read')
  assert.equal(game.move,2)
  assert.ok(game.exchange?.round===2 || (!game.exchange && game.players[1].count===17))
})

test('all three bot levels lock in together and wait for the human', async t=>{
  t.mock.timers.enable({apis:['Date'],now:10000})
  const {send} = await roomWithSeats(true)
  await send(0,'settings',{version:4,custom:false,values:{},exchangeMode:'dice'})
  const start=await send(0,'start',{version:5})
  assert.equal(start.pollAfter,800)
  const {blue,count}=start.game.exchange
  assert.ok(blue>=3 && blue<=6 && blue===count)
  t.mock.timers.tick(800)
  const ready=await send(0,'read')
  assert.deepEqual(ready.game.exchange.ready,[false,true,true,true])
  assert.equal(ready.pollAfter,undefined)
  let result=await send(0,'exchange',{number:ready.game.number,move:0,indices:Array.from({length:count},(_,i)=>i)})
  if (count <= 4) result=await send(0,'exchangeDecision',{number:ready.game.number,move:1,again:false})
  assert.equal(result.game.turn,0)
  assert.equal(result.game.exchanged.received.length,count)
  assert.equal(result.game.players[0].count,17)
  assert.equal(result.game.players[0].discards.length,0)
})
