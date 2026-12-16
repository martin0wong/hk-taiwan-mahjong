const terminals = [0,8,9,17,18,26,27,28,29,30,31,32,33]

export function sequence(t) {
  return t < 27 && t % 9 <= 6
}

// Start from the lowest remaining tile. The move validator stops at the
// first solution, while scoring compares every valid interpretation.
export function* hands(hand, meldCount = 0) {
  if (hand.length !== 17 - 3 * meldCount || meldCount < 0 || meldCount > 5) return
  const counts = Array(34).fill(0)
  for (const tile of hand) {
    if (!Number.isInteger(tile) || tile < 0 || tile >= 34 || ++counts[tile] > 4) return
  }
  const sets = []
  function* match(pair) {
    const t = counts.findIndex(n => n > 0)
    if (t < 0) {
      if (pair !== null) yield { type:'standard', pair, sets:[...sets] }
      return
    }
    if (pair === null && counts[t] >= 2) {
      counts[t] -= 2
      yield* match(t)
      counts[t] += 2
    }
    if (counts[t] >= 3) {
      counts[t] -= 3
      sets.push({type:'pung',tiles:[t,t,t]})
      yield* match(pair)
      sets.pop()
      counts[t] += 3
    }
    if (sequence(t) && counts[t+1] && counts[t+2]) {
      counts[t]--
      counts[t+1]--
      counts[t+2]--
      sets.push({type:'chow',tiles:[t,t+1,t+2]})
      yield* match(pair)
      sets.pop()
      counts[t]++
      counts[t+1]++
      counts[t+2]++
    }
  }
  yield* match(null)
  if (meldCount) return

  const distinct = counts.flatMap((n,i) => n ? [i] : [])
  const odd = distinct.filter(t => counts[t] % 2)
  if (odd.length === 1 && counts[odd[0]] === 3) {
    const pairs = distinct.filter(t => t !== odd[0]).flatMap(t => counts[t] === 4 ? [t,t] : [t])
    yield {type:'pairs', pairs, pung:odd[0]}
  }
  if (distinct.length === 16 && distinct.every((t,i) =>
    t >= 27 || !i || Math.floor(t/9) !== Math.floor(distinct[i-1]/9) || t-distinct[i-1] >= 3)) {
    yield {type:'apart',pair:distinct.find(t => counts[t] === 2)}
  }
  if (terminals.every(t => counts[t])) {
    const rest = []
    for (const t of distinct) {
      const n = counts[t] - Number(terminals.includes(t))
      for (let i = 0; i < n; i++) rest.push(t)
    }
    for (const pair of new Set(rest)) {
      if (!terminals.includes(pair)) continue
      const group = rest.slice()
      group.splice(group.indexOf(pair),1)
      const [a,b,c] = group
      if (a === c || (sequence(a) && b === a+1 && c === a+2)) {
        yield {type:'orphans', pair, group}
      }
    }
  }
}

export function winning(hand, meldCount = 0) {
  return !hands(hand,meldCount).next().done
}
