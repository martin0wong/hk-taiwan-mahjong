export function winnerSeats(result) {
  if (result?.type !== 'win') return []
  return result.winners ?? [result.winner]
}

// A shared discard exists only once, on the result. Each winning seat gets
// a complete 17-tile view for scoring and display, with that tile last.
export function completeHand(game, seat) {
  const hand = game.players[seat].hand
  const result = game.result
  return result?.winners?.includes(seat) ? [...hand, result.tile] : hand
}
