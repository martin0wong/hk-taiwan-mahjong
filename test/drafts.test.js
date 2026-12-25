import test from 'node:test'
import assert from 'node:assert/strict'
import { command } from '../lib/rooms.js'
import { read, save } from '../lib/store.js'
import { emptyLedger } from '../lib/score.js'
import { deal } from '../lib/game.js'

async function win() {
  const {code,token} = await command({action:'create',name:'Private host'})
  const guest = await command({action:'join',code,name:'Private guest'})
  for (const name of ['West','North']) await command({action:'join',code,name})
  const previous = await read(code)
  const room = JSON.parse(previous)
  const game = deal(0,3,{wall:Array(80).fill(3)})
  game.players[0].hand = [0,1,2,3,4,5,9,10,11,12,13,14,18,19,20,33,33]
  game.result = {type:'win',winner:0,from:1}
  room.game = game
  room.ledger = emptyLedger()
  room.version++
  assert.ok(await save(code,previous,room))
  const host = {code,token,version:room.version,number:game.number,winner:0}
  const report = {action:'report',...host,apply:false,awards:{flower:1}}
  return {host,report,guest:guest.token}
}

test('drafts require a valid seat, current winning hand and changed fan counts',async () => {
  const {host,report,guest} = await win()
  const initial = await command({...host,action:'read'})
  for (const change of [
    {token:'x'}, {version:1}, {number:42}, {winner:1}, {winner:undefined}, {token:guest,apply:true},
    {awards:null}, {awards:[]}, {awards:{unknown:1}}, {awards:{self:9}}, {awards:{self:1.5}},
    {awards:{...initial.game.automaticAwards[0],flower:0}}, {apply:undefined}, {apply:'yes'},
  ]) assert.ok((await command({...report,...change})).error)
  assert.deepEqual(await command({...host,action:'read'}),initial)
})

test('each player gets a private draft without changing the room or making an external request',async t => {
  const {host,report,guest} = await win()
  const before = await read(host.code)
  const network = t.mock.method(globalThis,'fetch',async () => { throw new Error('Unexpected request') })
  // Even stale clients cannot ask the server to file an issue or supply its text.
  const [first,second] = await Promise.all([
    command({...report,publish:true,title:'Client text',body:'Client text'}),
    command({...report,token:guest,awards:{self:1}}),
  ])
  assert.equal(network.mock.callCount(),0)
  for (const response of [first,second]) {
    const {draft} = response.report
    assert.ok(draft.title.startsWith('Scoring'))
    assert.ok(draft.body.includes('Automatic'))
    for (const privateText of [host.token,guest,'Private','Client text']) {
      assert.ok(!JSON.stringify(draft).includes(privateText))
    }
    assert.equal(response.version,host.version)
    assert.equal(response.score.byWinner[0].reviewed,false)
  }
  assert.notEqual(first.report.draft.body,second.report.draft.body)
  assert.equal(await read(host.code),before)
  assert.equal((await command({...host,action:'read'})).report,undefined)
})

test('the host can apply the correction with the draft while the draft stays private',async () => {
  const {host,report,guest} = await win()
  const initial = await command({...host,action:'read'})
  const draft = await command(report)
  const applied = await command({...report,apply:true})
  assert.deepEqual(applied.report,draft.report)
  assert.equal(applied.version,host.version+1)
  assert.equal(applied.score.byWinner[0].reviewed,true)
  assert.deepEqual(applied.game.automaticAwards,initial.game.automaticAwards)
  const other = await command({...host,action:'read',token:guest})
  assert.equal(other.report,undefined)
  assert.deepEqual(other.score,applied.score)
  const redraft = await command({...report,token:guest,version:other.version})
  assert.deepEqual(redraft.report,draft.report)
})

test('ordinary edits stay private and closing a room ends access to hand drafts',async () => {
  const {host,guest,report} = await win()
  const review = await command({...host,action:'review',awards:report.awards})
  assert.equal(review.report,undefined)
  const closed = await command({...host,version:review.version,action:'settle'})
  assert.deepEqual(closed.final.totals,review.score.totals)
  assert.equal((await command({...report,version:review.version,apply:true})).error,'stale')
  assert.equal((await command({...report,token:guest})).error,'stale')
  assert.deepEqual((await command({...host,action:'read'})),closed)
})
