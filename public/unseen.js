// Only count tiles this seat knows about, even when given the full game.
// The proposed discard is still in hand. Moving it to the river won't
// change the count. Claimed discards already moved into their melds.
export function unseenTiles(players, seat, last) {
  const left = Array(34).fill(4)
  for (const tile of players[seat].hand) if (tile < 34) left[tile]--
  for (const [i, player] of players.entries()) {
    for (const tile of player.discards) left[tile]--
    for (const meld of player.melds) {
      if (i !== seat && meld.type === 'concealed') continue
      for (const tile of meld.tiles) left[tile]--
    }
  }
  // While a kong can be robbed, its fourth tile is public but hasn't
  // joined the exposed pung yet. Ordinary discards are already in a river.
  if (last?.rob) left[last.tile]--
  return left
}
