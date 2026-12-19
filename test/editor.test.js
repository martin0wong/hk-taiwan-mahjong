import test from 'node:test'
import assert from 'node:assert/strict'
import { exchangeSelector, fanList, handDraft } from '../public/editor.js'
import { entries } from '../public/fan.js'

const en = value => value
const zh = (_,value) => value
const keys = html => [...html.matchAll(/data-key="([^"]+)"/g)].map(m => m[1])
const catalog = entries.map(e => e.key)

test('the settings list keeps every tier in catalog order with searchable category labels', () => {
  const html = fanList(en,{self:0})
  assert.doesNotMatch(html,/<details/)
  assert.deepEqual(keys(html),catalog)
  assert.match(html,/一級 · 自摸<small>Basics · Self-draw<\/small>/)
  assert.match(html,/特殊 · 槓摸 · 2<small>Events · Kong replacement · 2<\/small>/)
  assert.match(html,/data-key="self" data-base="1" value="0"/)
  assert.match(fanList(zh,{}),/data-search="一級 · 自摸 basics · self-draw"/)
})

test('counted awards appear first, then removed automatic awards, with no duplicate fields', () => {
  const counts = {flat:1,flower:2,kongDraw_1:1}
  const baseline = {flat:1,flower:1,ding:1}
  const html = fanList(zh,{}, {counts,baseline,winner:2})
  const preferred = ['flower','kongDraw_1','flat','ding']
  assert.deepEqual(keys(html),[...preferred,...catalog.filter(key => !preferred.includes(key))])
  assert.match(html,/data-key="flower" data-base="1" value="2"/)
  assert.match(html,/data-key="ding" data-base="1" value="0"/)
  assert.deepEqual(entries.map(e => e.key),catalog)
})

function room() {
  return {
    seat:0,host:0,reporting:'automatic',handValues:{flower:3,noHonor:3},
    game:{automaticAwards:{2:{flower:1}}},
    score:{closed:false,byWinner:{2:{lines:[{key:'noHonor',count:1}]}}},
  }
}

test('a report starts from current counts and compares them to the original, even at equal prices', () => {
  const r = room()
  const draft = handDraft(r,2,true)
  assert.equal(draft.total,3)
  assert.equal(draft.original,3)
  assert.deepEqual(draft.payload(true),{winner:2,awards:{noHonor:1},apply:true,publish:true})
  assert.equal(draft.payload(false).apply,false)
  delete draft.counts.noHonor
  draft.counts.flower = 1
  assert.equal(draft.changed,false)
  assert.equal(draft.payload(true),null)
  assert.deepEqual(r.score.byWinner[2].lines,[{key:'noHonor',count:1}])
})

test('ordinary host reviews stay separate from reports and use the current counts as baseline', () => {
  const draft = handDraft(room(),2)
  assert.equal(draft.changed,false)
  draft.counts.noHonor = 2
  assert.equal(draft.changed,true)
  assert.equal(draft.total,6)
  assert.deepEqual(draft.payload(),{winner:2,awards:{noHonor:2}})
})

test('guests and hosts after settlement may report but cannot apply corrections', () => {
  const closed = room()
  closed.score.closed = true
  for (const r of [closed,{...room(),seat:1}]) {
    assert.equal(handDraft(r,2).payload(),null)
    assert.equal(handDraft(r,2,true).payload(true).apply,false)
  }
})

test('manual mode and unresolved issue submissions only prepare a draft', () => {
  const r = room()
  assert.equal(handDraft({...r,reporting:'manual'},2,true).payload(false).publish,false)
  r.game.reported = {2:'manual'}
  assert.equal(handDraft(r,2,true).payload(true).publish,false)
})

test('opening exchange offers only off, fixed one-die and variable three-dice choices', () => {
  const html = exchangeSelector(en,'fixed',true)
  assert.deepEqual([...html.matchAll(/option value="([^"]+)"/g)].map(m => m[1]),['off','fixed','dice'])
  assert.match(html,/value="fixed" selected>1 die · 3 tiles/)
  assert.match(exchangeSelector(zh,'dice'),/value="dice" selected>三骰 · 換一至六張/)
})
