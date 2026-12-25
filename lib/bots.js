import { dealerBonus, score } from './score.js'
import { unseenTiles } from '../public/unseen.js'

export const levels = ['easy', 'medium', 'hard']
const typicalValue = 20

// Cache decompositions for one decision. A pair can fill either a partial
// set or the eyes. For equal sets and eyes, only the most links matter.
function distanceCalculator() {
  const memo = new Map()
  function groups(suit, honors) {
    const i = suit.findIndex(n => n)
    if (i < 0) return [{sets:0, links:0, eyes:0}]
    const key = suit.join('')
    if (memo.has(key)) return memo.get(key)
    const best = []
    function take(indices, set = 0, link = 0, pair = 0) {
      for (const t of indices) suit[t]--
      for (const g of groups(suit, honors)) {
        const sets = g.sets + set
        const links = g.links + link
        const eyes = g.eyes || pair
        const index = sets * 2 + eyes
        if (!best[index] || links > best[index].links) best[index] = {sets,links,eyes}
      }
      for (const t of indices) suit[t]++
    }
    take([i])
    if (suit[i] >= 3) take([i,i,i], 1)
    if (suit[i] >= 2) take([i,i], 0, 1, 1)
    if (!honors) {
      if (suit[i+1] && suit[i+2]) take([i,i+1,i+2], 1)
      if (suit[i+1]) take([i,i+1], 0, 1)
      if (suit[i+2]) take([i,i+2], 0, 1)
    }
    const choices = best.filter(Boolean)
    memo.set(key, choices)
    return choices
  }

  return function distance(hand, open) {
    const counts = Array(34).fill(0)
    for (const t of hand) counts[t]++
    const suits = [0,9,18,27].map(i => groups(counts.slice(i,i+9), i === 27))
    let best = 10
    function combine(i, sets, links, eyes) {
      if (i === suits.length) {
        // Five sets plus a pair. Zero means one draw from winning.
        best = Math.min(best, 10 - sets * 2 - Math.min(links, 5 - sets + eyes))
        return
      }
      for (const g of suits[i]) combine(i+1, sets+g.sets, links+g.links, eyes || g.eyes)
    }
    combine(0, open, 0, 0)
    if (!open) {
      const pairs = counts.reduce((n,c) => n + Math.floor(c/2), 0)
      best = Math.min(best, 8 - pairs - Number(counts.includes(3)))
    }
    return best
  }
}

function without(hand, tiles) {
  const remaining = hand.slice()
  for (const t of tiles) remaining.splice(remaining.indexOf(t),1)
  return remaining
}

function claim(options, player, distance) {
  const {hand, melds} = player
  let best = options.findIndex(o => o.type === 'pass')
  let steps = distance(hand, melds.length)
  for (const [i,o] of options.entries()) {
    if (!o.use) continue
    const after = distance(without(hand,o.use), melds.length+1)
    if (after < steps || (after === steps && o.type === 'kong')) {
      best = i
      steps = after
    }
  }
  return best
}

// A repeat adds half the old pull, rounded up. A reversal saves the
// same amount, since only floor(old/2) is settled. Both affect the swing.
function discardRisk(tile, view, seat, left, pulls) {
  let loss = 0
  const rank = tile % 9
  const runs = tile >= 27 ? 0 : Number(rank >= 2) + Number(rank <= 6) + Number(rank > 0 && rank < 8)
  for (const [i,p] of view.players.entries()) {
    if (i === seat) continue
    const pull = pulls.find(d => (d.from === seat && d.to === i) || (d.to === seat && d.from === i))
    const swing = Math.ceil((pull?.amount ?? 0) / 2)
    const ready = p.ding ? 1 : Math.min(0.9, 0.06 + p.melds.length * 0.09 + (80-view.remaining) * 0.006)
    // A previous discard is evidence, never a guarantee of safety here.
    const danger = (0.2 + left[tile] * 0.15 + runs * 0.27) * (p.discards.includes(tile) ? 0.25 : 1)
    loss += ready * danger * 0.04 * (typicalValue + dealerBonus(view,seat,i) + (p.ding ? 5 : 0) + swing)
  }
  return loss
}

// Project one round of live waits using real fan prices and the current
// ledger. Weight an opponent's discard below our own draw, since they can
// keep the tile. The caller passes a filtered view with no wall or rival hands.
function readyGain(view, seat, ledger, overrides, candidate, left) {
  const {rest, tile, waits} = candidate
  const players = view.players.slice()
  const own = players[seat]
  players[seat] = {...own, ding:true, discards:[...own.discards,tile]}
  const before = score(ledger,view).totals[seat]
  let gain = 0
  for (const wait of waits) {
    players[seat].hand = [...rest,wait]
    for (let from = 0; from < 4; from++) {
      const result = {type:'win',winner:seat,from}
      const outcome = score(ledger, {players, dealer:view.dealer, round:view.round, transfers:view.transfers,
        missingWithHonors:view.missingWithHonors, overrides, result})
      gain += left[wait] * (outcome.totals[seat] - before) * (from === seat ? 1 : 0.4)
    }
  }
  return gain
}

// Rank distinct faces, protecting live waits and progress towards a hand.
// Round outwards at the quartiles and split an even median at random.
function ranked(candidates, level, random) {
  candidates.sort((a,b) => a.value - b.value)
  const end = candidates.length - 1
  const index = level === 'easy' ? Math.floor(end/4) : level === 'hard' ? Math.ceil(3*end/4)
    : Math.floor(end/2) + (end % 2 && random() < 0.5 ? 1 : 0)
  const ties = candidates.filter(c => c.value === candidates[index].value)
  return ties[Math.floor(random() * ties.length)]
}

function discardMove(view, seat, tile) {
  const {hand} = view.players[seat]
  const followDraw = view.drawn && view.chase?.tile === tile && hand.at(-1) === tile
  const action = view.dingOptions.some(o => o.discard === tile) ? 'ding' : 'discard'
  return {action, index:followDraw ? hand.length-1 : hand.indexOf(tile)}
}

function discard(view, seat, level, ledger, overrides, distance, random) {
  const {hand, melds} = view.players[seat]
  const left = unseenTiles(view.players,seat)
  const unseen = left.reduce((a,b) => a+b)
  const candidates = []
  for (const tile of new Set(hand)) {
    if (tile >= 34) continue
    const waits = view.dingOptions.find(o => o.discard === tile)?.waits
    if (view.dingOptions.length && !waits) continue
    const rest = without(hand,[tile])
    const steps = waits || view.dead || !view.remaining ? 0 : distance(rest,melds.length)
    candidates.push({tile, rest, steps, waits})
  }
  const closest = Math.min(...candidates.map(c => c.steps))
  const viable = candidates.filter(c => c.steps === closest)
  if (viable.length === 1) return discardMove(view,seat,viable[0].tile)
  for (const c of viable) {
    let gain = 0
    if (c.waits) {
      gain = readyGain(view,seat,ledger,overrides,c,left)
    } else if (!view.dead && view.remaining) {
      // Before ready, use the number of unseen improving draws as a
      // proxy for the chance of reaching a typical 20-point win.
      for (let t = 0; t < 34; t++) {
        if (left[t] && distance([...c.rest,t],melds.length) < c.steps) gain += left[t] * typicalValue / (1+c.steps)
      }
    }
    c.value = gain / Math.max(1,unseen) - discardRisk(c.tile,view,seat,left,ledger.pulls)
  }
  return discardMove(view,seat,ranked(viable,level,random).tile)
}

// Send isolated tiles first, re-evaluating pairs and nearby ranks after each pick.
function exchangeMove(hand, count) {
  const slots = hand.flatMap((v,i) => v < 34 ? [i] : [])
  const indices = []
  const links = i => slots.reduce((total,j) => {
    const gap = Math.abs(hand[i]-hand[j])
    if (i === j) return total
    if (!gap) return total+5
    if (hand[i] >= 27 || Math.floor(hand[i]/9) !== Math.floor(hand[j]/9)) return total
    return total + Math.max(0,3-gap)
  },0)
  while (indices.length < count) {
    const pick = slots.reduce((a,b) => links(a) <= links(b) ? a : b)
    indices.push(pick)
    slots.splice(slots.indexOf(pick),1)
  }
  return {action:'exchange',indices}
}

export function botMove(view, seat, level, ledger, overrides, random = Math.random) {
  const {options, players} = view
  const player = players[seat]
  if (view.exchange?.deciding) {
    // Repeat only if the usual outgoing tiles can be spared without
    // moving the dealer farther from a winning hand.
    const {hand} = player
    const {indices} = exchangeMove(hand,view.exchange.count)
    const distance = distanceCalculator()
    const rest = hand.filter((_,i) => !indices.includes(i))
    return {action:'exchangeDecision',again:distance(rest,0) === distance(hand,0)}
  }
  if (view.exchange?.stacks) {
    const indices = view.exchange.stacks.map(({count}) => Math.floor(random()*count))
    return {action:'collect',indices}
  }
  if (view.exchange) return exchangeMove(player.hand,view.exchange.count)
  const choose = index => ({action:'choose',index})
  const win = options.findIndex(o => ['win','sevenRob','oneRob'].includes(o.type))
  if (win >= 0) return choose(win)
  if (view.decidingFlower) {
    const hide = options.some(o => o.risk !== undefined)
    return choose(options.findIndex(o => o.type === (hide ? 'hide' : 'reveal')))
  }
  const distance = distanceCalculator()
  if (view.claiming) return choose(claim(options,player,distance))
  const {hand, melds, ding} = player
  if (ding && hand.at(-1) < 34) return {action:'discard',index:hand.length-1}
  // Completing a chase avoids paying the jackpot. Wins, flowers and
  // locked draws have priority. A matching discard can still declare Ding.
  if (view.chase?.count === 3 && hand.includes(view.chase.tile)) {
    return discardMove(view,seat,view.chase.tile)
  }
  if (!view.dingOptions.length) {
    for (const [i,o] of options.entries()) {
      const concealed = o.type === 'concealed'
      const rest = without(hand, Array(concealed ? 4 : 1).fill(o.tile))
      if (distance(rest,melds.length + Number(concealed)) <= distance(hand,melds.length)) return choose(i)
    }
  }
  return discard(view,seat,level,ledger,overrides,distance,random)
}
