// Only count tiles this seat knows about, even when given the full game.
// The proposed discard is still in hand. Moving it to the river won't
// change the count. Claimed discards already moved into their melds.
export function unseenTiles(players, seat) {
  const left = Array(34).fill(4)
  for (const tile of players[seat].hand) if (tile < 34) left[tile]--
  for (const [i, player] of players.entries()) {
    for (const tile of player.discards) left[tile]--
    for (const meld of player.melds) {
      if (i !== seat && meld.type === 'concealed') continue
      for (const tile of meld.tiles) left[tile]--
    }
  }
  return left
}
