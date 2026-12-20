import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'

// Exercise the real request loop with a saved seat. Deliberately allow a
// cancelled fetch to deliver its old response after the next one finishes.
async function client(t) {
  t.mock.timers.enable({apis:['setTimeout']})
  const window = new EventTarget()
  const document = new EventTarget()
  const main = Object.assign(new EventTarget(), {querySelector:() => null})
  const dialog = Object.assign(new EventTarget(), {querySelector:() => null, close(){}})
  const elements = {main,dialog,header:{},'#toast':{}}
  document.querySelector = selector => elements[selector]
  document.documentElement = {}
  document.body = {classList:{toggle(){},contains:() => false}}
  const globals = {
    window, document, location:{search:'?room=ABCDEF'}, history:{replaceState(){}},
    localStorage:{sound:'off'}, sessionStorage:{getItem:() => 'saved',removeItem(){}},
  }
  for (const [key,value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(() => original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key])
  }
  const calls = []
  t.mock.method(globalThis,'fetch',(_, {body,signal}) => new Promise((resolve,reject) => {
    const reply = async data => {
      resolve({ok:true,json:async() => data})
      await setImmediate()
    }
    calls.push({input:JSON.parse(body),signal,reply,reject})
  }))
  await import('../public/app.js?test=' + encodeURIComponent(t.name))
  return {window, document, main, calls, tick:ms => t.mock.timers.tick(ms)}
}

const lobby = version => ({
  version, code:'ABCDEF', seat:0, host:0, names:['East','South','West','North'], settings:{},
})

test('returning to a frozen tab replaces a stalled read and ignores the late snapshot', async t => {
  const {window,document,calls,tick,main} = await client(t)
  await calls[0].reply(lobby(1))
  tick(2000)
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  document.dispatchEvent(new Event('resume'))
  assert.equal(calls[1].signal.aborted,false)
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('focus'))
  tick(100)
  assert.equal(calls.length,3)
  assert.equal(calls[1].signal.aborted,true)
  assert.deepEqual(calls[2].input,{action:'read',code:'ABCDEF',token:'saved',version:1})
  await calls[2].reply({...lobby(3),names:['East','South','West','New player']})
  await calls[1].reply(lobby(2))
  assert.match(main.innerHTML,/New player/)
  tick(2000)
  assert.equal(calls[3].input.version,3)
})

test('return during a move queues one read without cancelling or repeating the move', async t => {
  const {window,document,calls,tick} = await client(t)
  await calls[0].reply(lobby(1))
  document.closest = () => ({matches:() => false,dataset:{action:'start'}})
  document.dispatchEvent(new Event('click'))
  window.dispatchEvent(new Event('focus'))
  window.dispatchEvent(new Event('online'))
  tick(100)
  assert.equal(calls.length,2)
  assert.equal(calls[1].signal.aborted,false)
  await calls[1].reply(lobby(2))
  tick(100)
  assert.deepEqual(calls.map(c => c.input.action),['read','start','read'])
  assert.equal(calls[2].input.version,2)
})

test('focus, network recovery and a restored page each restart polling for an active seat', async t => {
  const {window,calls,tick} = await client(t)
  await calls[0].reply(lobby(1))
  window.dispatchEvent(new Event('pageshow'))
  tick(100)
  assert.equal(calls.length,1)
  window.dispatchEvent(new Event('focus'))
  tick(100)
  calls[1].reject(new Error('offline'))
  await setImmediate()
  window.dispatchEvent(new Event('online'))
  tick(100)
  await calls[2].reply(lobby(1))
  window.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))
  tick(100)
  await calls[3].reply({error:'expired'})
  window.dispatchEvent(new Event('focus'))
  tick(5000)
  assert.equal(calls.length,4)
})
