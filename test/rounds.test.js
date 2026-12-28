import assert from 'node:assert/strict'
import test from 'node:test'
import { command } from '../lib/rooms.js'
import { emptyLedger, finalTally, score } from '../lib/score.js'
import { read, save } from '../lib/store.js'

async function table() {
  const {code,token} = await command({action:'create',name:'A'})
  const send = (action,extra={}) => command({code,token,action,...extra})
  const guest = await send('join',{name:'B'})
  await send('join',{name:'C'})
  await send('bot',{target:3,version:3,level:'easy'})
  const first = await send('start',{version:4})
  async function finish(result,edit=()=>{}) {
    const raw = await read(code)
    const room = JSON.parse(raw)
    Object.assign(room.game,{result,awards:{}})
    delete room.autoAt
    edit(room)
    assert.ok(await save(code,raw,room))
    return room.version
  }
  return {send,first,finish,guest:guest.token}
}

test('dealer wins and draws repeat the same round, then each four rotations change wind', async () => {
  const {send,first,finish,guest} = await table()
  assert.deepEqual(first.game.round,{wind:0,hand:1,repeats:0})
  assert.equal((await send('settle',{version:first.version})).error,'stale')
  const win = {type:'win',winner:0,from:1}
  let repeats = 0
  for (const result of [win,{type:'draw'},win]) {
    const version = await finish(result)
    const next = await send('start',{version})
    assert.equal(next.game.dealer,0)
    assert.deepEqual(next.game.round,{wind:0,hand:1,repeats:++repeats})
    assert.equal((await send('start',{version})).error,'stale')
    assert.deepEqual((await send('read',{token:guest})).game.round,next.game.round)
  }
  for (let i = 1; i <= 16; i++) {
    const version = await finish({type:'win',winner:i%4,from:(i+3)%4})
    const next = await send('start',{version})
    assert.equal(next.game.dealer,i%4)
    assert.deepEqual(next.game.round,{wind:Math.floor(i/4)%4,hand:i%4+1,repeats:0})
  }
})

test('rooms from before round tracking infer the first wind from the starting dealer', async () => {
  const {send,finish} = await table()
  const version = await finish({type:'draw'}, room => {
    room.game.dealer = 3
    delete room.game.round
  })
  assert.deepEqual((await send('read')).game.round,{wind:0,hand:4,repeats:0})
  const next = await send('start',{version})
  assert.deepEqual(next.game.round,{wind:0,hand:4,repeats:1})
})

const hand = (winner,from,repeats) => ({
  dealer:2, round:{wind:1,hand:3,repeats}, awards:{}, result:{type:'win',winner,from},
})

test('連幾拉幾 applies per dealer pair before 拉數, leaving fan and immediate payments alone', () => {
  for (const [repeats,base] of [5,15,25,35].entries()) {
    const dealer = score(undefined,{...hand(2,2,repeats),extraFan:4})
    assert.equal(dealer.points.base,base)
    assert.deepEqual(dealer.totals,[-base-4,-base-4,3*(base+4),-base-4])
    assert.deepEqual(score(undefined,hand(0,2,repeats)).totals,[base,0,-base,0])
    assert.deepEqual(score(undefined,hand(0,1,repeats)).totals,[5,-5,0,0])
    const other = score(undefined,hand(1,1,repeats))
    assert.equal(other.points.value,5)
    assert.equal(other.points.dealerValue,repeats ? base : undefined)
    assert.deepEqual(other.totals,[-5,base+10,-base,-5])
  }
  const first = score(undefined,hand(2,0,0))
  const second = score(first.ledger,hand(2,0,1))
  assert.equal(second.ledger.pulls[0].amount,23) // 15 + ceil(5 × 1.5)
  const third = score(second.ledger,hand(2,0,2))
  assert.deepEqual(third.ledger.settled,[-60,0,60,0])
  const reverse = score(second.ledger,hand(0,2,2))
  assert.deepEqual(reverse.totals,[14,0,-14,0])
  const shared = hand(2,0,2)
  shared.result.winners = [2,3]
  shared.transfers = [{type:'concealed',to:2}]
  assert.deepEqual(score(undefined,shared).totals,[-35,-5,40,0])
  assert.deepEqual(score(undefined,{...shared,dealer:0}).totals,[-55,-5,40,20])
})

test('closing a draw pays full pulls before selecting the lowest seats and allocating odd points', () => {
  const game = {dealer:2,result:{type:'draw'}}
  const previous = {settled:[0,-10,0,5],pulls:[{from:3,to:1,amount:10,count:2}],jackpot:5}
  // Full settlement moves the lowest score from seat 1 to seat 3.
  assert.deepEqual(finalTally(previous,game,'lowest'),{shares:[0,0,0,5],totals:[0,0,0,0]})
  assert.deepEqual(finalTally(previous,game,'all'),{shares:[1,1,1,2],totals:[1,1,1,-3]})
  const tied = {...emptyLedger(),settled:[-10,5,-10,0],jackpot:15}
  assert.deepEqual(finalTally(tied,game,'lowest'),{shares:[7,0,8,0],totals:[-3,5,-2,0]})
  assert.deepEqual(finalTally(tied,game,'all'),{shares:[4,3,4,4],totals:[-6,8,-6,4]})
  assert.deepEqual(finalTally(tied,hand(2,2,1)),{totals:[-25,-10,50,-15]})
  assert.deepEqual(finalTally(undefined,game),{totals:[0,0,0,0]})
})

test('only the host can distribute an unclaimed pot, and retries cannot change the choice',async () => {
  const {send,finish,guest} = await table()
  const version = await finish({type:'draw'},room => {
    room.game.transfers = [{type:'miss',from:1,amount:5,tile:28}]
  })
  assert.equal((await send('settle',{version,token:guest,split:'lowest'})).error,'stale')
  for (const split of [undefined,'other',1]) {
    assert.equal((await send('settle',{version,split})).error,'invalid')
  }
  const [a,b] = await Promise.all(['all','lowest'].map(split=>send('settle',{version,split})))
  assert.deepEqual(a,b)
  assert.equal(a.final.totals.reduce((sum,n)=>sum+n),0)
  assert.deepEqual(a.final.bots,[false,false,false,true])
  const late = await send('read',{token:guest})
  assert.deepEqual(late.final,{...a.final,seat:1})
  assert.deepEqual(await send('read'),a)
})

test('lobby 3-dice roll assigns East from the host counterclockwise and clears when seats change', async () => {
  const {code,token} = await command({action:'create',name:'A'})
  const send = (action,extra={}) => command({code,token,action,...extra})
  assert.equal((await send('roll',{version:1})).error,'stale')
  const guest = await send('join',{name:'B'})
  await send('join',{name:'C'})
  await send('bot',{target:3,version:3,level:'easy'})
  assert.equal((await send('roll',{token:guest.token,version:4})).error,'stale')
  const rolled = await send('roll',{version:4})
  const {red,white,blue,total,host,east} = rolled.seatRoll
  assert.equal(host,0)
  assert.ok([red,white,blue].every(d => Number.isInteger(d) && d >= 1 && d <= 6))
  assert.equal(total,red+white+blue)
  assert.equal(east,(host+total-1)%4)
  assert.equal((await send('roll',{version:rolled.version})).error,'stale')
  assert.deepEqual((await send('read',{token:guest.token})).seatRoll,rolled.seatRoll)

  // Removing a seat clears the rolled wind assignment so the lobby must roll again.
  const removed = await send('remove',{target:3,version:rolled.version})
  assert.equal(removed.seatRoll,undefined)
  const refilled = await send('bot',{target:3,version:removed.version,level:'hard'})
  const rerolled = await send('roll',{version:refilled.version})
  const started = await send('start',{version:rerolled.version})
  assert.equal(started.seatRoll,undefined)
  assert.equal(started.game.dealer,rerolled.seatRoll.east)
  assert.deepEqual(started.game.round,{wind:0,hand:1,repeats:0})
})
