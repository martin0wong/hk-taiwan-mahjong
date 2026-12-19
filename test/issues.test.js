import test from 'node:test'
import assert from 'node:assert/strict'
import { command } from '../lib/rooms.js'
import { read, save } from '../lib/store.js'
import { emptyLedger } from '../lib/score.js'
import { deal } from '../lib/game.js'

async function win() {
  const {code,token} = await command({action:'create',name:'Private host'})
  const guest = await command({action:'join',code,name:'Private guest'})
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
  const report = {action:'report',...host,apply:false,publish:true,awards:{flower:1}}
  return {host,report,guest:guest.token}
}

const secret = 'mock-issue-token'
function github(t, handler) {
  const previous = process.env.GITHUB_ISSUES_TOKEN
  process.env.GITHUB_ISSUES_TOKEN = secret
  t.after(() => {
    if (previous === undefined) delete process.env.GITHUB_ISSUES_TOKEN
    else process.env.GITHUB_ISSUES_TOKEN = previous
  })
  return t.mock.method(globalThis,'fetch',handler)
}
const created = () => new Response('{"number":42}',{status:201})

test('ordinary reviews stay private and reports require a changed, valid count for this winning hand',async t => {
  const post = github(t,created)
  const {host,report,guest} = await win()
  const initial = await command({...host,action:'read'})
  for (const change of [
    {token:'x'}, {version:1}, {number:42}, {winner:1}, {winner:undefined}, {token:guest,apply:true},
    {awards:null}, {awards:[]}, {awards:{unknown:1}}, {awards:{self:9}}, {awards:{self:1.5}},
    {awards:{...initial.game.automaticAwards[0],flower:0}}, {publish:undefined}, {apply:'yes'},
  ]) assert.ok((await command({...report,...change})).error)
  const review = await command({...host,action:'review',awards:report.awards})
  assert.deepEqual(review.game.automaticAwards,initial.game.automaticAwards)
  assert.equal(review.score.byWinner[0].reviewed,true)
  assert.equal(post.mock.callCount(),0)
})

test('a draft is private to the requester, and a host may apply it without publishing',async t => {
  const post = github(t,created)
  delete process.env.GITHUB_ISSUES_TOKEN
  const {report,host,guest} = await win()
  const draft = await command({...report,token:guest})
  assert.equal(draft.reporting,'manual')
  assert.ok(draft.report.draft.body.includes('Automatic'))
  assert.equal(draft.version,host.version)
  assert.equal(draft.score.byWinner[0].reviewed,false)
  assert.ok(!JSON.stringify(draft.report).includes(guest))
  process.env.GITHUB_ISSUES_TOKEN = secret
  const applied = await command({...report,publish:false,apply:true})
  assert.deepEqual(applied.report,draft.report)
  assert.equal(applied.score.byWinner[0].reviewed,true)
  assert.equal((await command({...host,action:'read'})).report,undefined)
  assert.equal(post.mock.callCount(),0)
})

test('only one simultaneous report publishes, using server data and a fixed repository',async t => {
  const post = github(t,created)
  const {host,report} = await win()
  const input = {...report,apply:true,title:'Free text',body:'Free text',url:'https://example.org'}
  const results = await Promise.all([command(input),command(input)])
  const sent = results.find(r => r.report)
  assert.equal(post.mock.callCount(),1)
  assert.equal(sent.report.number,42)
  assert.equal(sent.score.byWinner[0].reviewed,true)
  assert.equal(sent.game.reported[0],42)
  assert.equal((await command({...input,version:sent.version})).error,'reported')
  assert.equal(post.mock.callCount(),1)
  const [url,options] = post.mock.calls[0].arguments
  assert.equal(url,'https://api.github.com/repos/martin0wong/hk-taiwan-mahjong/issues')
  assert.equal(options.method,'POST')
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.Authorization,'Bearer '+secret)
  assert.deepEqual(Object.keys(JSON.parse(options.body)).sort(),['body','title'])
  for (const privateText of [secret,host.token,'Private','Free text','https://example.org']) {
    assert.ok(!options.body.includes(privateText))
  }
  assert.ok(!JSON.stringify(sent).includes(secret))
})

test('a guest can report after settlement and never alters pulls, scores or closed status',async t => {
  github(t,created)
  const {host,guest,report} = await win()
  const closed = await command({...host,action:'settle'})
  const input = {...report,version:closed.version}
  assert.equal((await command({...input,apply:true})).error,'stale')
  const sent = await command({...input,token:guest})
  assert.equal(sent.game.reported[0],42)
  assert.deepEqual(sent.score,closed.score)
})

test('a failed POST offers a draft without leaking upstream details or risking a duplicate',async t => {
  const post = github(t,async () => { throw new Error(secret) })
  const {report} = await win()
  const failed = await command(report)
  assert.equal(failed.report.unconfirmed,true)
  assert.ok(failed.report.draft.body.includes('Automatic'))
  assert.ok(!JSON.stringify(failed).includes(secret))
  const again = await command({...report,version:failed.version})
  assert.deepEqual(again.report.draft,failed.report.draft)
  assert.equal(post.mock.callCount(),1)
})

test('an in-flight issue cannot overwrite a later room change or be posted twice',async t => {
  const {host,report} = await win()
  const post = github(t,async () => {
    const pending = await command({...host,action:'read'})
    assert.equal(pending.game.reported[0],'sending')
    assert.equal((await command({...report,version:pending.version})).error,'reported')
    await command({...host,version:pending.version,action:'score',extraFan:5})
    return created()
  })
  const result = await command(report)
  assert.equal(result.score.byWinner[0].extra,5)
  assert.equal(result.game.reported[0],42)
  assert.equal(post.mock.callCount(),1)
})

test('the shared hourly cap falls back to a draft across rooms',async t => {
  const post = github(t,created)
  const {report} = await win()
  const key = 'issues:'+Math.floor(Date.now()/3600000)
  assert.ok(await save(key,await read(key),10))
  const result = await command(report)
  assert.ok(result.report.draft.title)
  assert.equal(post.mock.callCount(),0)
})
