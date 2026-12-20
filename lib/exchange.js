import { randomInt } from 'node:crypto'

export const exchangeModes = ['off','fixed','dice']

// Older rooms and clients used a separate setting for the one-die rules.
export const normalizeExchangeMode = mode => mode === 'single' ? 'fixed' : mode

export function rollExchange(mode, roll = () => randomInt(1,7)) {
  const picks = [null,null,null,null]
  if (normalizeExchangeMode(mode) === 'fixed') {
    const red = roll()
    // Offset is the direction we send. Receiving from 上家 means sending to 下家.
    // A 1 or 6 has no single recipient and starts a second phase after submission.
    const offset = [2,4].includes(red) ? 1 : [3,5].includes(red) ? 3 : null
    return {red,white:null,blue:null,offset,count:3,picks}
  }
  // In blue die mode, totals of 5 and 9 point back at the sender.
  const rerolls = []
  let red, white, blue, offset
  do {
    blue = roll()
    red = roll()
    white = roll()
    offset = (red + white - 1) % 4
    if (!offset || blue < 3) rerolls.push([red,white,blue])
  } while (!offset || blue < 3)
  return {red,white,blue,rerolls,offset,count:blue,picks}
}

// Left, across, right from the picker. Clients only choose positions.
const sources = seat => [(seat+3)%4,(seat+2)%4,(seat+1)%4]

function receipt({red,white,blue,offset,sent,received,first},seat) {
  const source = (seat+4-offset)%4
  return {red,white,blue,offset,
    sent:sent[seat],received:received ? received[seat] : sent[source],
    ...(received ? {sources:sources(seat)} : {}),
    ...(first ? {first:{sent:first[seat],received:first[source]}} : {})}
}

// Each seat confirms against the same move number. A refresh can recover
// its own locked slots. Other seats only see who has confirmed.
export function exchangeView(game, seat) {
  const view = {}
  if (game.exchanged) {
    view.exchanged = {...receipt(game.exchanged,seat),opening:game.discardCount===0}
  }
  if (game.exchange) {
    const {count,blue,red,white,rerolls,offset,picks,stacks,deciding,round} = game.exchange
    const info = view.exchange = {count,blue,red,white,offset}
    if (deciding) info.deciding = true
    else if (stacks) info.stacks = sources(game.turn).map(i=>({seat:i,count:stacks[i].length}))
    else Object.assign(info,{rerolls,round,ready:picks.map(Boolean),selected:picks[seat]})
  }
  return view
}

export function decideExchange(game, seat, again) {
  if (!game.exchange?.deciding || seat !== game.dealer || typeof again !== 'boolean') return false
  if (again) {
    const {count,red,white,blue,offset} = game.exchange
    game.exchange = {count,red,white,blue,offset,round:2,picks:[null,null,null,null]}
  } else delete game.exchange
  return true
}

export function confirmExchange(game, seat, indices) {
  const {count,picks,red,white,blue,offset,round} = game.exchange
  const {hand} = game.players[seat]
  if (picks[seat] || !Array.isArray(indices) || indices.length !== count) return false
  const slots = [...new Set(indices)]
  if (slots.length !== count || !slots.every(i =>
    Number.isInteger(i) && i >= 0 && i < hand.length && hand[i] < 34)) return false
  picks[seat] = slots
  if (picks.every(Boolean)) {
    // Snapshot every outgoing set before replacing any tile.
    const sent = picks.map((selected,i) => selected.map(slot => game.players[i].hand[slot]))
    if (offset === null) {
      for (const [i,player] of game.players.entries()) {
        player.hand = player.hand.filter((_,slot) => !picks[i].includes(slot))
      }
      game.exchange = {red,white,blue,offset,count,sent,stacks:sent.map(row=>row.slice()),received:[]}
      game.turn = game.dealer
      return true
    }
    for (const [i,player] of game.players.entries()) {
      const incoming = sent[(i+4-offset)%4]
      picks[i].forEach((slot,j) => { player.hand[slot] = incoming[j] })
      player.hand.sort((a,b)=>a-b)
    }
    const first = round === 2 ? game.exchanged.sent : undefined
    game.exchanged = {red,white,blue,offset,sent,first}
    // Blue is absent in the fixed game. Only the first three-dice
    // exchange can pause for the dealer, before the opening draw.
    if (!first && (blue === 3 || blue === 4)) {
      game.exchange = {red,white,blue,offset,count,deciding:true}
    } else delete game.exchange
  }
  return true
}

export function collectExchange(game, seat, indices) {
  const {stacks,received,red,white,blue,offset,sent} = game.exchange
  const from = sources(seat)
  if (seat !== game.turn || !Array.isArray(indices) || indices.length !== from.length ||
      !from.every((s,i) => Number.isInteger(indices[i]) && indices[i] >= 0 && indices[i] < stacks[s].length)) return false
  // Validate the whole turn before taking anything from the three stacks.
  received[seat] = from.map((s,i) => stacks[s].splice(indices[i],1)[0])
  const {hand} = game.players[seat]
  hand.push(...received[seat])
  hand.sort((a,b)=>a-b)
  game.turn = (seat+1)%4
  if (game.turn === game.dealer) {
    game.exchanged = {red,white,blue,offset,sent,received}
    delete game.exchange
  }
  return true
}
