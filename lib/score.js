import { winnerSeats } from './results.js'
import { automatic, price } from './patterns.js'

const base = 5
const cutAt = 3
const collection = {concealed:base, seasons:base, flowers:1}

// 連 N 拉 N adds two 5-point units per repeat, only on the dealer's pairs.
export function dealerBonus(game, from, to) {
  return game.dealer === from || game.dealer === to ? 2 * base * (game.round?.repeats ?? 0) : 0
}

export function emptyLedger() {
  return { settled: [0,0,0,0], pulls: [], jackpot:0 }
}

function transfer(totals, { from, to, amount }) {
  totals[from] -= amount
  totals[to] += amount
}

// The previous hand's ledger is immutable until redeal. Recomputing a result
// for a host correction or a refresh must never compound a pull twice.
export function score(previous = emptyLedger(), game) {
  return settleHand(previous, game)
}

export function settleHand(previous, game, awards) {
  const ledger = { settled: [...previous.settled], pulls: [], jackpot:previous.jackpot ?? 0 }
  const payments = []
  function settle(pull, reason, amount = pull.amount) {
    const payment = { ...pull, amount, reason }
    payments.push(payment)
    transfer(ledger.settled, payment)
  }

  const winners = winnerSeats(game.result)
  // Immediate transfers never open or settle pulls. A null endpoint is the pot.
  for (const event of game.transfers ?? []) {
    if (event.type === 'chase' || event.type === 'miss') {
      const {type,tile,from,amount} = event
      ledger.settled[from] -= amount
      ledger.jackpot += amount
      payments.push({from,to:null,tile,amount,reason:type})
    } else {
      const amount = collection[event.type]
      for (let from = 0; from < 4; from++) {
        if (from !== event.to) settle({from,to:event.to,amount},event.type)
      }
    }
  }
  const selfDraw = winners.length === 1 && game.result.from === winners[0] &&
    !game.result.flower && !game.result.rob
  if (ledger.jackpot && selfDraw) {
    ledger.settled[winners[0]] += ledger.jackpot
    payments.push({from:null,to:winners[0],amount:ledger.jackpot,reason:'jackpot'})
    ledger.jackpot = 0
  }
  const byWinner = {}
  const debts = []
  for (const winner of winners) {
    const { from } = game.result
    const edit = game.corrections?.[winner] ?? game
    const lines = price(awards ?? edit.awards ?? automatic(game, winner), game.overrides)
    const fan = lines.reduce((sum,line) => sum + line.total,0)
    const extra = edit.extraFan ?? 0
    const handBase = base + dealerBonus(game,from,winner)
    const value = handBase + fan + extra
    const points = { base:handBase, lines, fan, extra, value, reviewed: !!edit.awards }
    byWinner[winner] = points
    const payers = from === winner ? [0,1,2,3].filter(i => i !== winner) : [from]
    for (const payer of payers) {
      // On a non-dealer self-draw only the dealer pays the higher amount.
      const extraBase = from === winner && winner !== game.dealer ? dealerBonus(game,payer,winner) : 0
      if (extraBase) points.dealerValue = value + extraBase
      debts.push({ from:payer, to:winner, value:value+extraBase })
    }
  }

  // Resolve old pairs once against the whole outcome. Processing wins as
  // separate hands would settle a co-winner's pull before it can repeat.
  for (const pull of previous.pulls) {
    if (debts.some(d => d.from === pull.from && d.to === pull.to)) continue
    if (debts.some(d => d.from === pull.to && d.to === pull.from)) {
      settle(pull, 'half', Math.floor(pull.amount / 2))
    } else if (!winners.length || (winners.includes(pull.to) && !winners.includes(pull.from))) {
      ledger.pulls.push(pull)
    } else {
      settle(pull, 'full')
    }
  }
  for (const { from, to, value } of debts) {
    const old = previous.pulls.find(p => p.from === from && p.to === to)
    const amount = value + Math.ceil((old?.amount ?? 0) * 1.5)
    const pull = { from, to, amount, count: (old?.count ?? 0) + 1 }
    if (pull.count === cutAt) settle(pull, 'cut')
    else ledger.pulls.push(pull)
  }

  const points = winners.length === 1 ? byWinner[winners[0]] : null
  if (game.settled) {
    for (const pull of ledger.pulls) settle(pull, 'end')
    ledger.pulls = []
  }
  const totals = [...ledger.settled]
  for (const pull of ledger.pulls) transfer(totals, pull)
  return { ledger, totals, payments, points, byWinner, closed: !!game.settled }
}

export function finalTally(previous, game, split) {
  const { totals, ledger:{jackpot} } = score(previous,{...game,settled:true})
  if (!jackpot) return {totals}
  if (split !== 'all' && split !== 'lowest') return null

  // Rank after all pulls settle, before distributing any part of the pot.
  // Stable sorting keeps tied seats in dealer-first turn order.
  const order = [0,1,2,3].map(i => (game.dealer+i)%4).sort((a,b) => totals[a]-totals[b])
  const recipients = split === 'all' ? order : order.filter(i => totals[i] === totals[order[0]])
  const shares = [0,0,0,0]
  for (const [index,seat] of recipients.entries()) {
    shares[seat] = Math.floor(jackpot / recipients.length) + Number(index < jackpot % recipients.length)
    totals[seat] += shares[seat]
  }
  return {totals, shares}
}
