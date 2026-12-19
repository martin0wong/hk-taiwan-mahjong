// Keep the live run separate from its completed payments. A room can
// replay this hand against the previous ledger after a score correction.
export function chaseDiscard(game, seat, tile, drawn) {
  const run = game.chase
  if (run && (run.first + run.count) % 4 === seat) {
    if (run.tile === tile) {
      run.count++
      if (drawn) run.amount *= 2
      if (run.count === 4) {
        game.chases ??= []
        game.chases.push({type:'chase', tile, from:run.first, amount:run.amount})
        delete game.chase
      }
      return
    }
    if (run.count === 3) {
      game.chases ??= []
      game.chases.push({type:'miss', tile:run.tile, from:seat, amount:5})
    }
  }
  // The opening discard sets the base, even if it came from the wall.
  const terminal = tile % 9 === 0 || tile % 9 === 8
  game.chase = {first:seat, tile, count:1, amount:tile >= 27 || terminal ? 5 : 15}
}
