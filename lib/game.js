import { randomInt } from 'node:crypto'
import { winning, sequence } from './hands.js'
import { completeHand, winnerSeats } from './results.js'
import { unseenTiles } from '../public/unseen.js'
import { chaseDiscard } from './chase.js'
import { rollExchange, confirmExchange, collectExchange, decideExchange, exchangeView } from './exchange.js'

export { winning }

// Three consecutive nine-tile suits, seven honors, then eight bonus tiles.
const regular = 34
const order = (a, b) => a - b
const copies = (hand, tile) => hand.filter(t => t === tile).length

export function shuffledWall() {
  const tiles = Array.from({ length: 144 }, (_, i) => i < 136 ? Math.floor(i / 4) : i - 102)
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  }
  return tiles
}

// Pause only for a possible 7–1 split. Never inspect other concealed tiles
// to decide which options to show. The flower stays in the drawer's hand.
function flowerChoices(game) {
  const { players, turn } = game
  const own = players[turn]
  if (own.dead) return
  const other = players.findIndex((p,i) => i !== turn && p.flowers.length)
  const total = players.reduce((n,p) => n + p.flowers.length, 0)
  const mine = own.flowers.length
  if (total === 7 && mine === 6) {
    return [{ type:'sevenRob', from:other }, { type:'reveal' }]
  }
  if (total === 7 && players[other]?.flowers.length === 7) {
    // Exposing the last flower without claiming it gives the seven-holder
    // a 七搶一. Keeping it concealed sacrifices the drawer's hand.
    const options = [{ type:'reveal', risk:other }, { type:'hide' }]
    if (game.oneRob !== false) options.unshift({ type:'oneRob', from:other })
    return options
  }
  if (total === 6 && (players[other]?.flowers.length === 6 || (mine === 6 && game.oneRob !== false))) {
    return [{ type:'reveal' }, { type:'hide' }]
  }
}

// Record the award on reveal. A later flower steal moves the tiles,
// but it neither reverses an earlier payment nor earns a new quartet.
function revealFlower(game, tile) {
  const flowers = game.players[game.turn].flowers
  flowers.push(tile)
  const seasons = [34,35,36,37].every(t => flowers.includes(t))
  if (tile < 38 && seasons) {
    game.transfers.push({type:'seasons', to:game.turn})
  } else if (tile >= 38 && !seasons && [38,39,40,41].every(t => flowers.includes(t))) {
    // 一台草 only pays before 一台花. Both conditions are per seat.
    game.transfers.push({type:'flowers', to:game.turn})
  }
}

function draw(game, kind = 'normal') {
  const player = game.players[game.turn]
  if (kind === 'normal') game.replacements = { kongs:0, flowers:0 }
  if (kind === 'kong') game.replacements.kongs++
  while (game.wall.length) {
    const tile = kind === 'normal' ? game.wall.shift() : game.wall.pop()
    if (tile >= regular) {
      const options = flowerChoices(game)
      if (!options) {
        revealFlower(game, tile)
        game.replacements.flowers++
        kind = 'flower'
        continue
      }
      game.pendingFlower = options
    }
    player.hand.push(tile)
    game.drawn = true
    return
  }
  game.result = { type: 'draw' }
}

function finishFlower(game, win) {
  const { winner, from } = win
  const player = game.players[winner]
  player.flowers.push(...game.players[from].flowers.splice(0))
  game.turn = winner
  draw(game, 'flower')
  if (game.result || player.hand.length + player.melds.length * 3 !== 17) {
    game.result = { type:'draw', reason:'noReplacement' }
    return
  }
  game.result = win
}

function decideFlower(game, choice) {
  const player = game.players[game.turn]
  delete game.pendingFlower
  if (choice.type === 'hide') {
    player.dead = true
  } else {
    revealFlower(game, player.hand.pop())
    game.replacements.flowers++
    if (choice.from !== undefined || choice.risk !== undefined) {
      const win = {
        type:'win', winner:choice.risk ?? game.turn, from:choice.from ?? game.turn,
        flower:choice.risk !== undefined ? 'sevenRob' : choice.type,
      }
      if (game.dealt === undefined) return finishFlower(game, win)
      // Finish the opening sixteen for everyone before taking tile 17.
      game.openingWin = win
    }
    draw(game, 'flower')
  }
  if (game.dealt !== undefined) continueDeal(game)
}

function continueDeal(game) {
  while (game.dealt < 64 && !game.pendingFlower && !game.result) {
    game.turn = (game.dealer + game.dealt) % 4
    game.dealt++
    draw(game)
  }
  if (game.pendingFlower || game.result) return
  delete game.dealt
  for (const player of game.players) player.hand.sort(order)
  if (game.openingWin) {
    const win = game.openingWin
    delete game.openingWin
    return finishFlower(game, win)
  }
  game.turn = game.dealer
  if (game.exchangeMode && game.exchangeMode !== 'off') {
    game.drawn = false
    game.exchange = rollExchange(game.exchangeMode)
    return
  }
  draw(game)
}

export function deal(dealer, number, {
  oneRob = true, wall = shuffledWall(), missingWithHonors = false, exchangeMode = 'off',
  round = {wind:0, hand:1, repeats:0},
} = {}) {
  const game = {
    number, dealer, round, turn: dealer, move: 0, wall, oneRob, missingWithHonors, exchangeMode, dealt:0,
    players: Array.from({ length: 4 }, () => ({ hand: [], flowers: [], melds: [], discards: [], ding: false })),
    last: null, votes: null, result: null, drawn: false, discardCount: 0, discardHistory: [], transfers: [],
  }
  continueDeal(game)
  return game
}

// Only use information available to this seat. Counting the actual wall or
// another seat's concealed kong would leak information through the controls.
function dingOptions(game, seat) {
  const { hand, melds, ding } = game.players[seat]
  if (game.result || game.exchange || game.votes || game.turn !== seat || ding || !game.wall.length ||
      game.pendingFlower || game.players[seat].dead) return []
  const left = unseenTiles(game.players,seat)
  const options = []
  for (const discard of new Set(hand)) {
    const rest = hand.slice()
    rest.splice(rest.indexOf(discard), 1)
    // The proposed discard moves to the river, so all options can
    // share the counts from before the discard.
    const waits = winningTiles(rest,melds.length,left)
    if (!waits.length) continue
    options.push({discard,waits})
  }
  return options
}

export function claims(game, seat) {
  if (game.turn === seat || game.players[seat].dead) return []
  const { hand, melds, ding } = game.players[seat]
  const t = game.last.tile
  const options = []
  if (winning([...hand, t], melds.length)) options.push({ type: 'win' })
  if (ding || game.last.rob) return options.length ? [...options, { type: 'pass' }] : []
  const count = copies(hand, t)
  if (count === 3 && game.wall.length) options.push({ type: 'kong', use: [t, t, t] })
  if (count >= 2) options.push({ type: 'pung', use: [t, t] })
  if (seat === (game.turn + 1) % 4 && t < 27) {
    for (let start = Math.max(0, t - 2); start <= t; start++) {
      if (!sequence(start)) continue
      const use = [start, start + 1, start + 2].filter(tile => tile !== t)
      if (use.every(tile => hand.includes(tile))) options.push({ type: 'chow', use })
    }
  }
  if (options.length) options.push({ type: 'pass' })
  return options
}

export function choices(game, seat) {
  if (game.result || game.exchange) return []
  if (game.votes) return game.votes[seat] ? [] : claims(game, seat)
  if (seat !== game.turn) return []
  if (game.pendingFlower) return game.pendingFlower
  if (game.players[seat].dead) return []
  const { hand, melds } = game.players[seat]
  const options = []
  if (game.drawn) {
    if (winning(hand, melds.length)) options.push({ type: 'win' })
    if (game.wall.length && !game.players[seat].ding) {
      for (const tile of new Set(hand)) {
        if (copies(hand, tile) === 4) options.push({ type: 'concealed', tile })
        if (melds.some(m => m.type === 'pung' && m.tiles[0] === tile)) options.push({ type: 'add', tile })
      }
    }
  }
  return options
}

// A locked hand has just one forced play unless the seat can win or
// must decide what to do with a flower. A hidden flower stays in hand.
export function autoDiscard(game, seat = game.turn, options) {
  const player = game.players[seat]
  return !game.result && !game.votes && game.turn === seat && game.drawn &&
    player.ding && player.hand.at(-1) < regular && !(options ?? choices(game,seat)).length
}

function winningTiles(hand, meldCount, left) {
  const waits = []
  for (let tile = 0; tile < regular; tile++) {
    if ((!left || left[tile] > 0) && winning([...hand,tile],meldCount)) waits.push(tile)
  }
  return waits
}

function declaredWaits(game, seat) {
  const player = game.players[seat]
  if (!player.ding || player.dead || game.result) return []
  // An older room may have a declaration but no saved preview. Exclude
  // the current draw when reconstructing the locked hand.
  const sets = player.melds.length
  return player.dingWaits ?? winningTiles(player.hand.slice(0,16-3*sets),sets)
}

function take(player, tile) {
  player.hand.splice(player.hand.indexOf(tile), 1)
}

function interrupt(game) {
  delete game.chase
  game.interrupted = true
  for (const p of game.players) endOneShot(p)
}

function endOneShot(player) {
  delete player.oneShotUntil
  delete player.oneShot
}

// A win cannot preempt another win. Collect every eligible answer in seat
// order, ignoring outstanding lower claims as soon as a win is certain.
function resolve(game) {
  const priority = { win: 3, pung: 2, kong: 2, chow: 1, pass: 0 }
  const winners = []
  let best = 0
  let claimant
  for (let step = 1; step <= 3; step++) {
    const seat = (game.turn + step) % 4
    const action = game.votes[seat] ?? claims(game, seat)[0]
    if (action?.type === 'win') {
      if (!game.votes[seat]) return
      winners.push(seat)
    }
    if (action && priority[action.type] > best) {
      best = priority[action.type]
      claimant = seat
    }
  }
  if (best && !game.votes[claimant]) return
  const action = game.votes[claimant]
  game.votes = null
  game.move++
  if (!action) {
    if (game.last.rob) {
      const meld = game.players[game.turn].melds.find(m => m.type === 'pung' && m.tiles[0] === game.last.tile)
      meld.tiles.push(game.last.tile)
      meld.type = 'kong'
      game.last = null
      draw(game, 'kong')
      return
    }
    game.turn = (game.turn + 1) % 4
    draw(game)
    return
  }

  const source = game.players[game.turn]
  const tile = game.last.rob ? game.last.tile : source.discards.pop()
  if (!game.last.rob) {
    if (source.dingIndex === source.discards.length) {
      // A call frees this river slot. The next discard fills it, even if
      // several are called in a row. Only the original tile declared Ding.
      source.dingRiverSlot = source.dingIndex
      delete source.dingIndex
    }
    // Annotate only the accepted claim. A robbed added kong isn't a discard.
    const discard = game.discardHistory?.at(-1)
    if (discard) discard.claim = action.type
  }
  const player = game.players[claimant]
  if (action.type === 'win') {
    game.result = { type: 'win', winner: claimant, from: game.turn }
    if (winners.length === 1) player.hand.push(tile)
    else Object.assign(game.result, { winners, tile })
    if (game.last.rob) game.result.rob = true
  } else {
    interrupt(game)
    for (const t of action.use) take(player, t)
    player.melds.push({ type: action.type, tiles: [...action.use, tile].sort(order) })
  }
  game.turn = claimant
  game.last = null
  if (action.type === 'kong') {
    game.replacements = { kongs:0, flowers:0 }
    draw(game, 'kong')
  }
}

// The client chooses an index into server-computed options or their own hand.
export function play(game, seat, input) {
  if (game.result || input.number !== game.number || input.move !== game.move) return false
  if (game.exchange) {
    const {deciding,stacks} = game.exchange
    if (deciding) {
      if (input.action !== 'exchangeDecision' || !decideExchange(game,seat,input.again)) return false
    } else if (stacks) {
      if (input.action !== 'collect' || !collectExchange(game,seat,input.indices)) return false
    } else if (input.action !== 'exchange' || !confirmExchange(game,seat,input.indices)) return false
    // Each simultaneous selection shares a move. A dealer decision and
    // each turn to pick from stacks consume separate moves.
    if (deciding || !game.exchange?.picks) game.move++
    if (!game.exchange) draw(game)
    return true
  }
  const player = game.players[seat]
  const i = input.index
  if (!Number.isInteger(i) || i < 0) return false
  if (input.action === 'discard' || input.action === 'ding') {
    if (game.votes || game.pendingFlower || seat !== game.turn || i >= player.hand.length || player.hand[i] >= regular) return false
    if (player.ding && player.hand.at(-1) < regular && i !== player.hand.length - 1) return false
    if (input.action === 'ding') {
      const option = dingOptions(game, seat).find(o => o.discard === player.hand[i])
      if (!option) return false
      player.ding = true
      player.dingWaits = option.waits
      player.dingIndex = player.discards.length
      // Include this declaration and the next three discards, even across polls.
      player.oneShotUntil = game.discardCount + 4
      player.earlyDing = !game.interrupted && !player.discards.length
    } else endOneShot(player)
    game.discardCount++
    // Equal faces can occupy both a held slot and the new draw slot.
    chaseDiscard(game, seat, player.hand[i], game.drawn && i === player.hand.length - 1)
    const [tile] = player.hand.splice(i, 1)
    player.hand.sort(order)
    player.discards.push(tile)
    game.discardHistory?.push({ seat, tile, ding:input.action === 'ding' })
    game.drawn = false
    game.last = { seat, tile }
    game.move++
    game.votes = {}
    resolve(game)
    return true
  }
  const choice = choices(game, seat)[i]
  if (!choice || input.action !== 'choose') return false
  if (game.votes) {
    game.votes[seat] = choice
    resolve(game)
    return true
  }

  game.move++
  if (game.pendingFlower) {
    decideFlower(game, choice)
  } else if (choice.type === 'win') {
    game.result = { type: 'win', winner: seat, from: seat }
  } else {
    interrupt(game)
    const { tile } = choice
    if (choice.type === 'add') {
      take(player, tile)
      player.hand.sort(order)
      game.drawn = false
      game.last = {seat, tile, rob:true}
      game.votes = {}
      resolve(game)
      return true
    } else {
      player.hand = player.hand.filter(t => t !== tile)
      player.melds.push({ type: 'concealed', tiles: [tile, tile, tile, tile] })
      game.transfers.push({type:'concealed', to:seat})
    }
    player.hand.sort(order)
    draw(game, 'kong')
  }
  return true
}

// Older stored hands lack a full history. Never present a partial log.
export function completedDiscards(game) {
  if (game.result && game.discardHistory?.length === game.discardCount) return game.discardHistory
}

export function tableView(game, seat) {
  const { number, move, dealer, turn, drawn, result, last } = game
  const discardHistory = completedDiscards(game)
  const winners = winnerSeats(result)
  const options = choices(game, seat)
  return {
    number, move, dealer, round:game.round, turn, drawn, result, last,
    ...(discardHistory && { discardHistory }),
    missingWithHonors: game.missingWithHonors,
    ...exchangeView(game,seat),
    chase: result ? undefined : game.chase, transfers: game.transfers,
    remaining: game.wall.length, claiming: !!game.votes, options,
    autoDiscard: autoDiscard(game,seat,options),
    dingOptions: dingOptions(game, seat),
    dingWaits: declaredWaits(game, seat),
    decidingFlower: !!game.pendingFlower && seat === turn,
    dead: !!game.players[seat].dead,
    players: game.players.map(({ flowers, melds, discards, ding, dingIndex, dingRiverSlot }, index) => {
      const visible = seat === index || winners.includes(index)
      const hand = completeHand(game, index)
      const marker = dingIndex ?? dingRiverSlot
      return {
        hand: visible ? hand : null, count: hand.length, flowers, discards, ding,
        dingIndex: marker < discards.length ? marker : undefined,
        melds: melds.map(m => !visible && m.type === 'concealed' ? { type: m.type } : m),
      }
    }),
  }
}
