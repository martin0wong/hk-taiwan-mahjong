export function winnerSeats(result) {
  if (result?.type !== 'win') return []
  return result.winners ?? [result.winner]
}

// The deal's unique number changes even when the displayed round repeats.
export function nextDeal({dealer, result, round}) {
  if (result.type === 'draw' || winnerSeats(result).includes(dealer)) {
    return {dealer, round:{...round, repeats:round.repeats+1}}
  }
  const wind = round.hand === 4 ? (round.wind+1)%4 : round.wind
  return {dealer:(dealer+1)%4, round:{wind, hand:round.hand%4+1, repeats:0}}
}

// A shared discard exists only once, on the result. Each winning seat gets
// a complete 17-tile view for scoring and display, with that tile last.
export function completeHand(game, seat) {
  const hand = game.players[seat].hand
  const result = game.result
  return result?.winners?.includes(seat) ? [...hand, result.tile] : hand
}
