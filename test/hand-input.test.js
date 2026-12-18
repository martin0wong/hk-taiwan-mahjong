import test from 'node:test'
import assert from 'node:assert/strict'
import { bindHandInput } from '../public/hand-input.js'

function rack() {
  const listeners = {}
  const discards = []
  const previews = []
  const highlighted = new Set()
  const inspected = new Set()
  const hand = {setPointerCapture() {}}
  const cards = [0,1,2].map(index => ({
    dataset:{index:String(index)},
    closest(selector) {
      if (selector === '.hand') return hand
      return this.disabled && selector.includes(':enabled') ? null : this
    },
    matches:selector => selector === ':focus-visible',
    setPointerCapture() {},
    classList:{
      add:name => (name === 'inspected' ? inspected : highlighted).add(index),
      remove:() => { highlighted.delete(index); inspected.delete(index) },
    },
  }))
  const root = {
    addEventListener(type, listener) { listeners[type] = listener },
    ownerDocument:{elementFromPoint:x => cards[Math.floor(x / 30)]},
  }
  const reset = bindHandInput(root, index => discards.push(index), index => previews.push(index))
  function send(type, index, props = {}) {
    listeners[type]({
      type, target:cards[index], clientX:index*30+15, clientY:15, button:0,
      pointerType:'touch', isPrimary:true, pointerId:1, detail:1, ...props,
    })
  }
  return {send, reset, cards, discards, highlighted, inspected, previews}
}

test('mouse hover transfers the highlight and a single click discards', () => {
  const {send, cards, discards, highlighted, previews} = rack()
  send('pointerover',0,{pointerType:'mouse'})
  assert.deepEqual([...highlighted],[0])
  send('pointerout',0,{pointerType:'mouse',relatedTarget:cards[1]})
  assert.deepEqual([...highlighted],[1])
  assert.deepEqual(discards,[])
  send('click',1,{pointerType:'mouse'})
  assert.deepEqual(discards,[1])
  send('pointerout',1,{pointerType:'mouse'})
  assert.equal(highlighted.size,0)
  assert.deepEqual(previews,[0,1,undefined])
})

test('Ding swipes can inspect dimmed cards and never activate them', () => {
  const {send, cards, discards, previews} = rack()
  cards[0].disabled = true
  send('pointerdown',0)
  send('pointermove',0,{clientX:45})
  send('pointermove',0,{clientX:75})
  send('pointermove',0)
  send('pointerup',0,{clientX:45})
  send('click',1)
  assert.deepEqual(previews,[0,1,2,0,1])
  assert.deepEqual(discards,[])
})

test('a locked hand still tracks tiles on hover and touch, and clears on exit', () => {
  const {send, reset, cards, discards, highlighted, inspected, previews} = rack()
  for (const card of cards) card.disabled = true
  send('pointerover',2,{pointerType:'mouse'})
  assert.deepEqual([...inspected],[2])
  send('click',2,{pointerType:'mouse'})
  send('pointerout',2,{pointerType:'mouse'})
  assert.equal(inspected.size,0)
  send('pointerdown',1)
  send('pointerup',1)
  assert.deepEqual([...inspected],[1])
  assert.equal(highlighted.size,0)
  reset()
  assert.deepEqual(previews,[2,undefined,1,undefined])
  assert.deepEqual(discards,[])
})

test('a tap tolerates small movement and ignores the following compatibility click', () => {
  const {send, discards} = rack()
  send('pointerdown',1)
  send('pointerup',1,{clientY:19})
  send('click',1)
  assert.deepEqual(discards,[1])
  send('pointerdown',2,{pointerType:'mouse'})
  send('click',2,{pointerType:'mouse'})
  assert.deepEqual(discards,[1,2])
})

test('a swipe follows hit testing under pointer capture and needs a separate tap', () => {
  const {send, discards, highlighted} = rack()
  send('pointerdown',0)
  send('pointermove',0,{clientX:75})
  assert.deepEqual([...highlighted],[2])
  send('pointerup',0,{clientX:75})
  send('click',0)
  assert.deepEqual([...highlighted],[2])
  assert.deepEqual(discards,[])
  send('pointerdown',2)
  send('pointerup',2)
  assert.deepEqual(discards,[2])
})

test('returning to the starting tile after a swipe cannot discard it', () => {
  for (const clientX of [25,45,-10]) {
    const {send, discards} = rack()
    send('pointerdown',0)
    send('pointermove',0,{clientX})
    send('pointerup',0)
    send('click',0)
    assert.deepEqual(discards,[])
  }
})

test('interrupted touches and table updates cancel the gesture', () => {
  for (const event of ['pointercancel','lostpointercapture','pointerdown','reset']) {
    const {send, reset, discards, highlighted} = rack()
    send('pointerdown',0)
    if (event === 'reset') reset()
    else send(event,0,{isPrimary:false})
    send('pointerup',0)
    send('click',0)
    assert.deepEqual(discards,[])
    assert.equal(highlighted.size,0)
  }
})

test('keyboard activation still works after touch and skips locked cards', () => {
  const {send, cards, discards, highlighted} = rack()
  cards[0].disabled = true
  send('pointerdown',0)
  send('pointerup',0)
  send('click',0,{detail:0})
  assert.equal(highlighted.size,0)
  send('focusin',1)
  assert.deepEqual([...highlighted],[1])
  send('click',1,{detail:0})
  assert.deepEqual(discards,[1])
  send('focusout',1)
  assert.equal(highlighted.size,0)
})
