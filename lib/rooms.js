import { randomBytes, randomInt } from 'node:crypto'
import { autoDiscard, choices, deal, play, tableView } from './game.js'
import { botMove, levels } from './bots.js'
import * as defaultStore from './store.js'
import { emptyLedger, finalTally, score } from './score.js'
import { nextDeal, winnerSeats } from './results.js'
import { fanByKey } from '../public/fan.js'
import { exchangeModes, normalizeExchangeMode } from './exchange.js'
import { automatic } from './patterns.js'
import { buildReport } from './report.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const movePause = 800

function validEntries(entries, max) {
  return entries && typeof entries === 'object' && !Array.isArray(entries) &&
    Object.entries(entries).every(([key,n]) => Object.hasOwn(fanByKey,key) &&
      Number.isInteger(n) && n >= 0 && n <= max)
}

function editWinner(game, winner, input) {
  game.corrections ??= {}
  const edit = game.corrections[winner] ??= {awards:game.awards,extraFan:game.extraFan}
  if (input.action === 'score') {
    const extra = input.extraFan
    if (!Number.isInteger(extra) || extra < 0 || extra > 9999) return false
    edit.extraFan = extra
  } else if (input.awards === null) {
    delete edit.awards
  } else {
    if (!validEntries(input.awards,8)) return false
    edit.awards = Object.fromEntries(Object.entries(input.awards).filter(([,n]) => n > 0))
  }
  return true
}

function member(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 18 || /[\p{Cc}\p{Cf}]/u.test(name)) return null
  return { name: name.trim(), token: randomBytes(32).toString('hex') }
}

function finalView({seats,final},seat) {
  return {left:true, final:{...final, seat,
    names:seats.map(p => p.name), bots:seats.map(p => !!p.bot)}}
}

function activeBots({seats,game}) {
  if (!game || game.result) return []
  return seats.flatMap((p,i) => {
    if (!p?.bot) return []
    if (game.exchange?.picks) return game.exchange.picks[i] ? [] : [i]
    const active = game.votes ? choices(game,i).length : i === game.turn
    return active ? [i] : []
  })
}

// One visible play per deadline. Responses to the same discard can share
// a write, but resolving the claim must leave the next turn for later.
function playAutomaticMove(room) {
  const {game,seats,ledger} = room
  const {number,move,turn} = game
  if (autoDiscard(game)) {
    const index = game.players[turn].hand.length - 1
    if (!play(game,turn,{number,move,action:'discard',index})) throw new Error('Invalid Ding discard')
    return
  }
  for (const i of activeBots(room)) {
    const decision = botMove(tableView(game,i), i, seats[i].bot, ledger, game.overrides)
    if (!play(game,i,{number,move,...decision})) throw new Error('Invalid bot decision')
    if (game.move !== move) break
  }
}

function view(room, seat, entered = false) {
  const bots = room.seats.map(p => p?.bot ?? null)
  // Keep claim timing uniform. A human's forced-discard timer is private
  // so opponents cannot use the countdown to infer a winning draw.
  const turn = room.game?.turn
  let pollAfter
  if (room.game?.votes) {
    if (bots.some(Boolean)) pollAfter = movePause
  } else if (room.autoAt && (room.game.exchange || turn === seat || bots[turn])) {
    pollAfter = Math.max(0,room.autoAt-Date.now())
  }
  const game = room.game && tableView(room.game,seat)
  const points = room.game && score(room.ledger,room.game)
  if (game?.result?.type === 'win') {
    game.automaticAwards = {}
    for (const winner of winnerSeats(game.result)) {
      const {lines,reviewed} = points.byWinner[winner]
      game.automaticAwards[winner] = reviewed ? automatic(room.game,winner)
        : Object.fromEntries(lines.map(l => [l.key,l.count]))
    }
  }
  return {
    code: room.code, version: room.version, seat, host: room.host,
    names: room.seats.map(p => p?.name ?? null), bots, pollAfter,
    game,
    ...(room.seatRoll ? { seatRoll: room.seatRoll } : {}),
    settings: room.settings ?? { custom:false, values:{} },
    handValues: room.game?.overrides ?? {},
    score: points,
    ...(entered ? { token: room.seats[seat].token } : {}),
  }
}

export async function command(input, { read, save } = defaultStore) {
  if (!input || typeof input !== 'object') return { error: 'invalid' }
  const { action, code, token } = input
  const entering = action === 'join' || action === 'create'
  const guest = entering && member(input.name)
  if (entering && !guest) return { error: 'name' }
  if (action === 'create') {
    for (let n = 0; n < 5; n++) {
      const id = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
      const room = { code: id, version: 1, host: 0, seats: [guest, null, null, null], game: null }
      if (await save(id, null, room)) return view(room, 0, true)
    }
    return { error: 'busy' }
  }
  if (typeof code !== 'string' || !/^[A-Z2-9]{6}$/.test(code)) return { error: 'missing' }

  for (let attempt = 0; attempt < 6; attempt++) {
    const previous = await read(code)
    if (!previous) return { error: 'missing' }
    const room = JSON.parse(previous)
    if (room.settings?.exchangeMode) room.settings.exchangeMode = normalizeExchangeMode(room.settings.exchangeMode)
    let draft
    // Rooms created before automatic Ding discards used a bot-only timer.
    if (room.botAt) {
      room.autoAt = room.botAt
      delete room.botAt
    }
    const { seats, game, host } = room
    // Earlier rooms tracked the dealer but not completed winds or repeats.
    if (game && !game.round) game.round = {wind:0, hand:(game.dealer-host+4)%4+1, repeats:0}
    // Preserve deposits already booked under the rules in effect at the time.
    if (game && !game.transfers) {
      game.transfers = game.chases ?? []
      delete game.chases
    }
    if (host === -1) return { error: 'missing' }
    const move = game?.move
    let seat = seats.findIndex(p => p && !p.bot && p.token === token)
    if (room.final) {
      if (entering || seat < 0) return {error:'missing'}
      if (action === 'read' || action === 'leave' || (action === 'settle' && seat === host)) {
        return finalView(room,seat)
      }
      return {error:'stale'}
    }
    if (action === 'join') {
      seat = seats.indexOf(null)
      if (seat < 0) return { error: 'full' }
      if (seats.some(p => p?.name.toLowerCase() === guest.name.toLowerCase())) return { error: 'duplicate' }
      seats[seat] = guest
    } else if (seat < 0) {
      return { error: 'expired' }
    } else if (action === 'read') {
      // A hand already waiting for a forced discard at deployment has no timer.
      const due = room.autoAt ? Date.now() >= room.autoAt : game && autoDiscard(game)
      if (attempt || !due) return view(room, seat)
      playAutomaticMove(room)
    } else if (action === 'bot') {
      const {target,level} = input
      if (seat !== host || input.version !== room.version || (game && !game.result)) return {error:'stale'}
      if (!Number.isInteger(target) || target < 0 || target >= seats.length || !levels.includes(level)) {
        return {error:'invalid'}
      }
      if (seats[target] && !seats[target].bot) return {error:'stale'}
      const name = seats[target]?.name ?? ['Bot A','Bot B','Bot C','Bot D']
        .find(name => !seats.some(p => p?.name.toLowerCase() === name.toLowerCase()))
      seats[target] = {name, bot:level}
    } else if (action === 'leave' || action === 'remove') {
      const target = action === 'leave' ? seat : input.target
      if (action === 'remove' && (seat !== host || target === host || !Number.isInteger(target) ||
          !seats[target] || input.version !== room.version)) return { error: 'stale' }
      seats[target] = null
      if (target === host) room.host = seats.findIndex(p => p && !p.bot)
      room.game = null
      room.ledger = null
      delete room.seatRoll
    } else if (action === 'settings') {
      if (seat !== host || (game && !game.result) || input.version !== room.version) return { error:'stale' }
      if (typeof input.custom !== 'boolean' || !validEntries(input.values,9999)) return { error:'invalid' }
      const {oneRob = room.settings?.oneRob ?? true,
        missingWithHonors = room.settings?.missingWithHonors ?? false,
        exchangeMode:mode = room.settings?.exchangeMode ?? 'off'} = input
      const exchangeMode = normalizeExchangeMode(mode)
      if (typeof oneRob !== 'boolean' || typeof missingWithHonors !== 'boolean' ||
          !exchangeModes.includes(exchangeMode)) return { error:'invalid' }
      const values = Object.fromEntries(Object.entries(input.values).filter(([key,n]) => n !== fanByKey[key].value))
      room.settings = {custom:input.custom,values}
      if (!oneRob) room.settings.oneRob = false
      if (missingWithHonors) room.settings.missingWithHonors = true
      if (exchangeMode !== 'off') room.settings.exchangeMode = exchangeMode
    } else if (action === 'settle') {
      if (seat !== host || !game?.result || input.version !== room.version) return {error:'stale'}
      const final = finalTally(room.ledger,game,input.split)
      if (!final) return {error:'invalid'}
      // Replace the playable room atomically. Keep only the final scores and
      // membership until normal expiry so disconnected players can catch up.
      const closed = {host,seats,final}
      if (await save(code,previous,closed)) return finalView(closed,seat)
      continue
    } else if (action === 'score' || action === 'review' || action === 'report') {
      const report = action === 'report'
      if (!game?.result || input.version !== room.version ||
          ((!report || input.apply) && (seat !== host || game.settled))) {
        return { error: 'stale' }
      }
      const winners = winnerSeats(game.result)
      const winner = input.winner ?? (winners.length === 1 ? winners[0] : undefined)
      if (!winners.includes(winner)) return { error:'invalid' }
      if (report) {
        if (input.number !== game.number || input.winner !== winner) return {error:'stale'}
        if (typeof input.apply !== 'boolean' || !validEntries(input.awards,8)) return {error:'invalid'}
        draft = buildReport(game,winner,input.awards)
        if (!draft) return {error:'unchanged'}
        // The draft goes only to the requester. Only a host correction writes to the room.
        if (!input.apply) return {...view(room,seat),report:{draft}}
      }
      if (!editWinner(game,winner,input)) return {error:'invalid'}
    } else if (action === 'roll') {
      if (seat !== host || seats.includes(null) || game || room.seatRoll || input.version !== room.version) {
        return { error: 'stale' }
      }
      const [red, white, blue] = [randomInt(1, 7), randomInt(1, 7), randomInt(1, 7)]
      const total = red + white + blue
      room.seatRoll = { red, white, blue, total, host, east: (host + total - 1) % 4 }
    } else if (action === 'start') {
      if (seat !== host || seats.includes(null) || (game && !game.result) || input.version !== room.version) {
        return { error: 'stale' }
      }
      const {dealer,round} = game ? nextDeal(game) : {dealer:room.seatRoll?.east ?? host}
      delete room.seatRoll
      room.ledger = game ? score(room.ledger, game).ledger : emptyLedger()
      const {oneRob,missingWithHonors,exchangeMode} = room.settings ?? {}
      room.game = deal(dealer, room.version + 1, {oneRob,missingWithHonors,exchangeMode,round})
      room.game.overrides = room.settings?.custom ? room.settings.values : {}
    } else if (!game || !play(game, seat, input)) {
      return { error: 'stale' }
    }
    const scheduled = room.game && (autoDiscard(room.game) || activeBots(room).length)
    if (!scheduled) delete room.autoAt
    else if (!room.autoAt || room.game.move !== move) room.autoAt = Date.now() + movePause
    room.version++
    if (await save(code, previous, room)) {
      if (draft) return {...view(room,seat),report:{draft}}
      return action === 'leave' ? { left: true } : view(room, seat, entering)
    }
  }
  return { error: 'busy' }
}
