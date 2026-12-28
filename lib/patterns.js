import { hands, winning } from './hands.js'
import { completeHand } from './results.js'
import { fanByKey, fanKey } from '../public/fan.js'

const suit = t => Math.floor(t / 9)
const rank = t => t % 9 + 1
const end = t => t < 27 && [1,9].includes(rank(t))
const general = t => t < 27 && [2,5,8].includes(rank(t))
const unique = list => [...new Set(list)]
const openTier = groups => Number(groups.every(g => !g.open))
const head = group => group.tiles[0]
// Timing, declaration and self-draw awards do not prevent a one-fan hand from
// qualifying as 雞糊 or 鴨糊.
const chickenIgnored = new Set([
  'self', 'ding', 'dingSelf', 'first', 'offDing',
  'rob', 'kongDraw', 'flowerDraw', 'mixedDraw', 'sea', 'river',
  'twoWins', 'threeWins', 'last', 'eightLast',
  'early4', 'early7', 'early10', 'skyDing', 'earthDing', 'sky', 'earth', 'human',
])

// Each line is a count, never a client-supplied point value.
export function price(counts, overrides = {}) {
  return Object.entries(counts).map(([key,count]) => {
    const value = overrides[key] ?? fanByKey[key].value
    return {key,count,value,total:count * value}
  })
}

function award(counts) {
  return (id,tier = 0,n = 1) => {
    const key = fanKey(id,tier)
    if (n) counts[key] = (counts[key] ?? 0) + n
  }
}

function events(game, winner, player, self, add) {
  const { from, winners } = game.result
  if (winners?.length === 2) add('twoWins')
  if (winners?.length === 3) add('threeWins')
  const { discardCount, interrupted, replacements, wall } = game
  // The regular Ding award depends on whether this shape earns 門前清自摸.
  if (self && (!player.ding || player.earlyDing)) add('self')
  if (player.ding) {
    if (player.earlyDing) add(winner === game.dealer ? 'skyDing' : 'earthDing')
    // Through the three intervening discards and the declarer's first draw.
    // Older saved rooms only have the oneShot flag and the declaration index.
    const inWindow = player.oneShotUntil !== undefined
      ? discardCount <= player.oneShotUntil
      : player.oneShot && player.dingIndex === player.discards.length - 1
    if (inWindow && !game.result.rob) add('first')
  }
  // A claimed declaration leaves the river, but stays in the discard log.
  const last = game.discardHistory?.at(-1)
  if (!self && !game.result.rob && last?.seat === from && last.ding && last.claim === 'win') add('offDing')
  if (game.result.rob) add('rob')
  if (self && replacements) {
    const {kongs,flowers} = replacements
    if (kongs && flowers) add('mixedDraw',Math.min(5,kongs+flowers-2))
    else if (kongs) add('kongDraw',kongs-1)
    else if (flowers) add('flowerDraw',flowers-1)
  }
  if (wall?.length === 0) add(self ? 'sea' : 'river')
  if (discardCount === undefined) return
  if (!interrupted && self && winner === game.dealer && discardCount === 0) add('sky')
  else if (!interrupted && self && !player.discards.length && winner !== game.dealer) add('earth')
  else if (!interrupted && !self && !player.discards.length && discardCount <= 4) add('human')
  else if (discardCount <= 4) add('early4')
  else if (discardCount <= 7) add('early7')
  else if (discardCount <= 10) add('early10')
}

function families(tiles, flowers, seat, closed, missingWithHonors, add) {
  const suited = tiles.filter(t => t < 27)
  const honors = suited.length !== tiles.length
  const suits = unique(suited.map(suit))
  if (!flowers.length && !honors) add('clean')
  else {
    if (!honors) add('noHonor')
    if (!flowers.length) add('noFlower')
  }
  for (const flower of flowers) add((flower-34)%4 === seat ? 'ownFlower' : 'flower')
  const seasons = flowers.filter(t => t < 38).length
  const plants = flowers.length - seasons
  if (flowers.length === 8) add('eight')
  else if (seasons === 4 || plants === 4) add('bouquet')
  else if (unique(flowers.map(t => (t-34)%4)).length === 4) add('grass')

  if (suits.length === 0) add('honors')
  if (suits.length === 1) add(honors ? 'halfFlush' : 'flush')
  if (suits.length === 2 && (!honors || missingWithHonors)) add('missing')
  if (suits.length === 3 && tiles.some(t => t >= 27 && t < 31) && tiles.some(t => t >= 31)) {
    add(seasons && plants ? 'seven' : 'five',Number(closed))
  }
  if (!suited.length) return
  if (!honors && !suited.some(t => rank(t) === 5)) add('noFive')
  if (!honors && !suited.some(end)) add('simple')
  if (!honors && suited.every(t => rank(t) < 5)) add('small')
  if (!honors && suited.every(t => rank(t) > 5)) add('large')
  if (!honors && suited.every(general)) add('allEyes')
  if (suited.every(end)) add(honors ? 'mixedTerm' : 'term')
}

// Only five sets are possible, so enumerating subsets is bounded by 31.
function subsets(groups, size) {
  const found = []
  for (let mask = 1; mask < (1 << groups.length); mask++) {
    const subset = groups.filter((_,i) => mask & (1 << i))
    if (subset.length === size) found.push(subset)
  }
  return found
}

function chows(runs, add) {
  for (const start of unique(runs.map(g => rank(head(g))))) {
    const group = runs.filter(g => rank(head(g)) === start)
    const suits = unique(group.map(g => suit(head(g))))
    if (group.length >= 4) {
      add(suits.length === 1 ? 'same4' : 'match'+group.length, openTier(group))
      continue
    }
    for (const s of suits) {
      const same = group.filter(g => suit(head(g)) === s)
      if (same.length >= 2) add('same'+same.length,openTier(same))
    }
    if (suits.length === 3) add('meet3',openTier(group))
    else if (suits.length === 2) {
      // Each physical chow can match a chow in the other suit. A repeated
      // sequence can therefore earn one open and one closed 相逢.
      for (const [a,b] of subsets(group,2)) {
        if (suit(head(a)) !== suit(head(b))) add('meet2',openTier([a,b]))
      }
    }
  }
  for (let s = 0; s < 3; s++) {
    // Reserve one 123 and one 789 for 清龍. Each remaining physical
    // 123 can pair with every remaining 789, at that pair's own tier.
    const reserved = runs.some(g => head(g) === s*9+3) ? 1 : 0
    const [low,high] = [s*9,s*9+6].map(t => runs.filter(g => head(g) === t)
      .sort((a,b) => a.open-b.open).slice(reserved))
    for (const a of low) for (const b of high) add('ends',openTier([a,b]))
  }
  const straights = {}
  const longest = {}
  // Count each choice of physical chows at its own tier. Start with the
  // longest runs to avoid scoring their shorter subsets again.
  for (let size = runs.length; size >= 3; size--) {
    for (const set of subsets(runs,size)) {
      const suits = unique(set.map(g => suit(head(g)))).length
      if (suits === 2) continue
      const ranks = set.map(g => rank(head(g))).sort((a,b) => a-b)
      if (size === 3 && ranks[0] === 1 && ranks[1] === 4 && ranks[2] === 7) {
        const id = suits === 1 ? 'straight' : 'mixedStraight'
        straights[id] = Math.max(straights[id] ?? 0,openTier(set))
        continue
      }
      if (!ranks.every((r,i) => r === ranks[0]+i)) continue
      const family = suits === 1 ? 'pure' : 'mixed'
      longest[family] ??= size
      if (size === longest[family]) add(family+size,openTier(set))
    }
  }
  for (const [id,tier] of Object.entries(straights)) add(id,tier)
}

function pungs(groups, pair, seat, roundWind, add) {
  const tiles = groups.map(head)
  const dragons = tiles.filter(t => t >= 31).length
  const winds = tiles.filter(t => t >= 27 && t < 31)
  add('dragon',0,dragons)
  for (const wind of winds) {
    add(wind === 27+roundWind ? 'wind' : 'otherWind')
    if (wind === 27+seat) add('direction')
  }
  if (dragons === 3) add('dragons',1)
  else if (dragons === 2 && pair >= 31) add('dragons')
  const small = pair >= 27 && pair < 31
  const size = winds.length + Number(small)
  if (size >= 3) add('winds'+size,Number(!small))

  const suited = tiles.filter(t => t < 27)
  for (const r of unique(suited.map(rank))) {
    const n = suited.filter(t => rank(t) === r).length
    if (n === 3) add('bro3',1)
    else if (n === 2) add(pair < 27 && rank(pair) === r ? 'bro3' : 'bro2')
  }
  for (let s = 0; s < 3; s++) {
    const own = suited.filter(t => suit(t) === s)
    if (own.includes(s*9) && own.includes(s*9+8)) add('endPungs')
    if (suit(pair) === s) own.push(pair)
    const runs = []
    for (const t of own.sort((a,b) => a-b)) {
      if (runs.at(-1)?.at(-1) !== t-1) runs.push([])
      runs.at(-1).push(t)
    }
    for (const run of runs) {
      const hasPair = run.includes(pair)
      if (run.length === 2 && !hasPair) add('sis2')
      if (run.length >= 3) add('sis'+run.length,Number(!hasPair))
    }
  }
}

function standard(shape, player, winningSet, waitCount, seat, roundWind, self, add) {
  const {pair,sets} = shape
  const winningTile = player.hand.at(-1)
  const groups = [
    ...player.melds.map(m => ({...m,open:m.type !== 'concealed'})),
    // A discard opens just the set it completes for pattern scoring.
    ...sets.map(g => ({...g,open:!self && g === winningSet})),
  ]
  const runs = groups.filter(g => g.type === 'chow')
  const triples = groups.filter(g => g.type !== 'chow')
  const concealed = triples.filter(g => !g.open).length
  const all = [...groups,{tiles:[pair,pair],open:false}]
  if (general(pair)) add('eyes')
  if (waitCount === 1) add('single')
  else if (winningSet?.type === 'pung') add('doubleWait')
  else if (!winningSet || winningSet.tiles[1] === winningTile ||
    (rank(head(winningSet)) === 1 && rank(winningTile) === 3) ||
    (rank(head(winningSet)) === 7 && rank(winningTile) === 7)) add('falseWait')

  if (runs.length === 5) {
    add(!player.flowers.length && pair < 27 ? 'bigFlat' : 'flat')
  }
  if (triples.filter(g => g.tiles.length === 4).length === 5) add('kongs')
  else if (concealed === 5 && self) add('hiddenPungs')
  else {
    if (triples.length === 5) add('pungs')
    if (concealed >= 2) add('hidden'+concealed)
  }
  if (player.melds.length === 5 && groups.every(g => g.open)) add(self ? 'semiOpen' : 'allOpen')

  const honor = g => head(g) >= 27
  const hasHonor = all.some(honor)
  if (runs.length && all.every(g => honor(g) || g.tiles.some(end))) add(hasHonor ? 'mixedOutside' : 'outside')
  if (pair < 27 && !end(pair) && all.every(g => honor(g) || g.tiles.some(t => rank(t) === rank(pair)))) {
    add(hasHonor ? 'mixedGarden' : 'garden')
  }

  for (const t of unique(runs.flatMap(g => g.tiles))) {
    const matching = all.filter(g => g.tiles.includes(t))
    if (matching.flatMap(g => g.tiles).filter(v => v === t).length !== 4) continue
    const n = matching.filter(g => g.type === 'chow').length
    add('four'+n,openTier(matching))
  }
  chows(runs,add)
  pungs(triples,pair,seat,roundWind,add)
}

function special(shape, waits, add) {
  if (shape.type !== 'pairs') {
    add(shape.type,Number(waits >= (shape.type === 'apart' ? 16 : 13)))
    return
  }
  const tiles = [...shape.pairs,shape.pung]
  add('pairs',Number(unique(tiles).length === 8))
  let longest = 0
  for (const t of shape.pairs) {
    if (t >= 27) continue
    let n = 1
    while (rank(t)+n <= 9 && shape.pairs.includes(t+n)) n++
    longest = Math.max(longest,n)
  }
  if (longest >= 3) add('chain',longest-3)
  const ranks = tiles.filter(t => t < 27).map(rank).sort((a,b) => a-b)
  if (ranks.length === 8 && ranks.every((r,i) => r === ranks[0]+i)) {
    add(unique(tiles.map(suit)).length === 1 ? 'pureSky' : 'mixedSky')
  }
}

export function automatic(game, winner = game.result.winner) {
  const { from, flower } = game.result
  if (flower) return { [flower]: 1 }
  const self = winner === from
  const player = { ...game.players[winner], hand: completeHand(game, winner) }
  const {hand, melds, flowers} = player
  const seat = (winner-game.dealer+4)%4
  const closed = melds.every(m => m.type === 'concealed')
  const tiles = [...hand,...melds.flatMap(g => g.tiles)]
  const final = hand.at(-1)
  const before = hand.slice(0,-1)
  const waits = []
  for (let t = 0; t < 34; t++) {
    if (tiles.filter(v => v === t).length - Number(t === final) >= 4) continue
    if (winning([...before,t],melds.length)) waits.push(t)
  }

  const common = {}
  const add = award(common)
  families(tiles,flowers,seat,closed,game.missingWithHonors,add)
  events(game,winner,player,self,add)
  const visible = game.players.flatMap(p => [...p.discards,...p.melds.filter(m => m.type !== 'concealed').flatMap(m => m.tiles)])
  if (!game.result.rob && visible.filter(t => t === final).length === 3) {
    const exhausted = waits.some(t => t !== final && visible.filter(v => v === t).length === 4)
    add(exhausted ? 'eightLast' : 'last')
  }

  let best
  let highest = -1
  for (const shape of hands(hand,melds.length)) {
    const targets = shape.type === 'standard' ? shape.sets.filter(g => g.tiles.includes(final)) : []
    if (shape.type !== 'standard' || shape.pair === final) targets.push(null)
    for (const target of targets) {
      const counts = {...common}
      // 十六不搭 is always concealed. Neither wait tier stacks with 七門齊.
      if (shape.type === 'apart') delete counts[fanKey('seven',1)]
      const addPattern = award(counts)
      // 門前清自摸 already pays for the draw. Keep the declaration as 聽牌.
      const closedSelf = self && closed && shape.type === 'standard'
      if (player.ding && !player.earlyDing) addPattern(self && !closedSelf ? 'dingSelf' : 'ding')
      if (shape.type === 'standard') {
        if (closed) addPattern(self ? 'closedSelf' : 'closed')
        standard(shape,player,target,waits.length,seat,game.round?.wind ?? 0,self,addPattern)
        // 大平糊 already requires no honors and no flowers, so it replaces 無字花.
        if (counts.bigFlat) delete counts.clean
      } else special(shape,waits.length,addPattern)
      // Determine the one-fan hand from its original pattern, independently
      // of house prices. A zero override must not create a chicken hand.
      // 雞糊 and 鴨糊 keep 爛花 rather than replacing it.
      const usual = price(counts).filter(line => !chickenIgnored.has(fanByKey[line.key].id))
      if (usual.length === 1 && usual[0].total === 1) {
        if (usual[0].key !== 'flower') delete counts[usual[0].key]
        addPattern(self ? 'duck' : 'chicken')
      }
      const total = price(counts,game.overrides).reduce((sum,line) => sum+line.total,0)
      if (total > highest) {
        highest = total
        best = counts
      }
    }
  }
  if (!best) throw new Error('Invalid winning hand')
  return best
}
