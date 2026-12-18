import test from 'node:test'
import assert from 'node:assert/strict'
import { deal, play, tableView } from '../lib/game.js'
import { tableCues } from '../public/sounds.js'

function move(g, seat, action, index) {
  const before = views(g)
  assert.ok(play(g,seat,{number:g.number,move:g.move,action,index}))
  return views(g).map((v,i)=>tableCues(before[i],v,i))
}

function views(g) {
  return [0,1,2,3].map(i=>structuredClone(tableView(g,i)))
}

function fixture() {
  const g = deal(0,10,{wall:Array(80).fill(12)})
  g.players[0].hand = [2]
  g.players[1].hand = [0,1]
  g.players[2].hand = [2,2]
  g.players[3].hand = [14]
  return g
}

test('a losing claim is silent and everyone hears the confirmed pung exactly once', () => {
  const g = fixture()
  const discard = move(g,0,'discard',0)
  assert.deepEqual(discard,[['discard'],['discard','turn'],['discard','turn'],['discard']])
  assert.deepEqual(move(g,1,'choose',0),[[],[],[],[]])
  assert.deepEqual(move(g,2,'choose',0),Array(4).fill(['pung']))
  const view = tableView(g,3)
  assert.deepEqual(tableCues(view,structuredClone(view),3),[])
  assert.deepEqual(tableCues(undefined,view,3),[])
})

test('a poll can skip the voting window and still announce a chow', () => {
  const g = fixture()
  const before = views(g)
  move(g,0,'discard',0)
  move(g,2,'choose',1)
  move(g,1,'choose',0)
  for (const [seat,view] of views(g).entries()) {
    assert.deepEqual(tableCues(before[seat],view,seat),['chow'])
  }
})

test('all kong types use the same call without exposing concealed tiles', () => {
  const g = fixture()
  g.players[0].hand = [8,8,8,8,11]
  assert.deepEqual(move(g,0,'choose',0),Array(4).fill(['kong']))
  assert.deepEqual(tableView(g,2).players[0].melds,[{type:'concealed'}])
  const h = fixture()
  h.players[1].hand = [4]
  h.players[2].hand = [2,2,2]
  move(h,0,'discard',0)
  assert.deepEqual(move(h,2,'choose',0),Array(4).fill(['kong']))
  const k = fixture()
  k.players[0].melds = [{type:'pung',tiles:[2,2,2]}]
  assert.deepEqual(move(k,0,'choose',0),Array(4).fill(['kong']))
})

test('Ding, discard wins, self draws and draws have distinct sounds, never replayed on review', () => {
  const g = fixture()
  g.players[0].hand = [0,1,2,3,4,5,9,10,11,18,19,20,27,27,27,31,33]
  g.players[1].hand = [31]
  assert.deepEqual(move(g,0,'ding',16),Array(4).fill(['ding']))
  move(g,1,'discard',0)
  assert.deepEqual(move(g,0,'choose',0),Array(4).fill(['win']))
  const finished = tableView(g,0)
  assert.deepEqual(tableCues(finished,structuredClone(finished),0),[])
  assert.deepEqual(tableCues(null,finished,0),[])
  const h = fixture()
  h.players[0].hand = g.players[0].hand.slice()
  assert.deepEqual(move(h,0,'choose',0),Array(4).fill(['self']))
  const k = fixture()
  k.wall = []
  k.players[0].hand = [33]
  assert.deepEqual(move(k,0,'discard',0),Array(4).fill(['draw']))
})
