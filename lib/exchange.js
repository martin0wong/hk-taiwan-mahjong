import { randomInt } from 'node:crypto'

export const exchangeModes = ['off','fixed','dice']

// Count the sender as one. A total of 5 or 9 points back at the sender.
export function rollExchange(mode, roll = () => randomInt(1,7)) {
  const rerolls = []
  let red, white, blue, offset
  do {
    blue = mode === 'dice' ? roll() : null
    red = roll()
    white = roll()
    offset = (red + white - 1) % 4
    if (!offset) rerolls.push(blue === null ? [red,white] : [red,white,blue])
  } while (!offset)
  return {red,white,blue,rerolls,offset,count:blue ?? 3,picks:[null,null,null,null]}
}

// Each seat confirms against the same move number. A refresh can recover
// its own locked slots. Other seats only see who has confirmed.
export function exchangeView(game, seat) {
  if (game.exchange) {
    const {count,blue,red,white,rerolls,offset,picks} = game.exchange
    return {exchange:{count,blue,red,white,rerolls,offset,ready:picks.map(Boolean),selected:picks[seat]}}
  }
  if (game.exchanged) {
    const {red,white,blue,offset,sent} = game.exchanged
    return {exchanged:{red,white,blue,offset,opening:game.discardCount===0,
      sent:sent[seat],received:sent[(seat+4-offset)%4]}}
  }
  return {}
}

export function confirmExchange(game, seat, indices) {
  const {count,picks,red,white,blue,offset} = game.exchange
  const {hand} = game.players[seat]
  if (picks[seat] || !Array.isArray(indices) || indices.length !== count) return false
  const slots = [...new Set(indices)]
  if (slots.length !== count || !slots.every(i =>
    Number.isInteger(i) && i >= 0 && i < hand.length && hand[i] < 34)) return false
  picks[seat] = slots
  if (picks.every(Boolean)) {
    // Snapshot every outgoing set before replacing any tile.
    const sent = picks.map((selected,i) => selected.map(slot => game.players[i].hand[slot]))
    for (const [i,player] of game.players.entries()) {
      const incoming = sent[(i+4-offset)%4]
      picks[i].forEach((slot,j) => { player.hand[slot] = incoming[j] })
      player.hand.sort((a,b)=>a-b)
    }
    game.exchanged = {red,white,blue,offset,sent}
    delete game.exchange
  }
  return true
}
