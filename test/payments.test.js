import assert from 'node:assert/strict'
import test from 'node:test'
import { newTransfers } from '../public/payments.js'

function view(payments,number=3,result=null) {
  return {code:'ABC234',game:{number,result},score:{payments}}
}
const miss = {from:3,to:null,amount:30,reason:'miss'}
const kong = [0,1,3].map(from => ({from,to:2,amount:5,reason:'concealed'}))

test('only new transfers animate, including separate collections between polls', () => {
  const first = view([miss])
  assert.deepEqual(newTransfers(null,first),[])
  assert.deepEqual(newTransfers(first,first),[])
  const updated = view([miss,...kong,...kong,{...miss,from:1},miss])
  assert.deepEqual(newTransfers(first,updated),[
    {from:[0,1,3],to:2,amount:5,reason:'concealed'},
    {from:[0,1,3],to:2,amount:5,reason:'concealed'},
    {from:[1],to:null,amount:30,reason:'miss'},
    {from:[3],to:null,amount:30,reason:'miss'},
  ])
})

test('a payout animates once, reviews and pulls stay quiet, and a fresh deal can pay immediately', () => {
  const payout = {from:null,to:2,amount:30,reason:'jackpot'}
  const win = view([miss,payout,{from:1,to:2,amount:20,reason:'cut'}],3,{type:'win'})
  assert.deepEqual(newTransfers(view([miss]),win),[{...payout,from:[null]}])
  assert.deepEqual(newTransfers(win,win),[])
  const seasons = view(kong.map(p => ({...p,amount:1,reason:'seasons'})),4)
  const expected = [{from:[0,1,3],to:2,amount:1,reason:'seasons'}]
  assert.deepEqual(newTransfers(win,seasons),expected)
  assert.deepEqual(newTransfers({code:'ABC234',game:null},seasons),expected)
})
