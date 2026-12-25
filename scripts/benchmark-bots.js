// Each batch plays three eight-hand tables. Rotate the fourth player's
// level so every tier gets the same number of seats and starting deals.
import { botMove, levels } from '../lib/bots.js'
import { choices, deal, play, tableView } from '../lib/game.js'
import { nextDeal, winnerSeats } from '../lib/results.js'
import { emptyLedger, score } from '../lib/score.js'

const batches = Number(process.argv[2] ?? 4)
if (!Number.isSafeInteger(batches) || batches < 1) throw new Error('Expected a positive number of batches')
const stats = Object.fromEntries(levels.map(level => [level,{wins:0,points:0}]))
let draws = 0
for (let batch = 0; batch < batches; batch++) {
  for (const [i,level] of levels.entries()) {
    const seats = [...levels.slice(i),...levels.slice(0,i)]
    seats.splice(1 + batch % 3, 0, level)
    if (batch % 2) seats.reverse()
    let next = {dealer:batch%4}
    let ledger = emptyLedger()
    for (let hand = 0; hand < 8; hand++) {
      const game = deal(next.dealer,hand,{round:next.round})
      while (!game.result) {
        const seat = game.votes ? seats.findIndex((_,s) => choices(game,s).length) : game.turn
        const move = botMove(tableView(game,seat),seat,seats[seat],ledger,game.overrides)
        if (!play(game,seat,{...move,number:hand,move:game.move})) throw new Error('Invalid bot decision')
      }
      const winners = winnerSeats(game.result)
      if (!winners.length) draws++
      next = nextDeal(game)
      for (const seat of winners) stats[seats[seat]].wins++
      const result = score(ledger,game)
      ledger = result.ledger
      if (hand === 7) seats.forEach((tier,s) => stats[tier].points += result.totals[s])
    }
  }
}
console.log(`${batches*24} hands, ${draws} draws, ${batches*32} hands per tier counting each seat.`)
console.table(levels.map(tier => ({
  tier, wins:stats[tier].wins, winRate:(stats[tier].wins*100/(batches*32)).toFixed(1)+'%',
  pointsPerHand:(stats[tier].points/(batches*32)).toFixed(2),
})))
