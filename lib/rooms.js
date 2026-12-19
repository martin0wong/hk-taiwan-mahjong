import { randomBytes, randomInt } from 'node:crypto'
import { autoDiscard, choices, deal, play, tableView } from './game.js'
import { botMove, levels } from './bots.js'
import { read, save } from './store.js'
import { emptyLedger, score } from './score.js'
import { winnerSeats } from './results.js'
import { fanByKey } from '../public/fan.js'
import { exchangeModes, normalizeExchangeMode } from './exchange.js'
import { automatic } from './patterns.js'
import { buildReport } from './report.js'
import { publishIssue, reportingMode } from './issues.js'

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

function reportStatus(game, winner) {
  const state = game.reported?.[winner]
  // A function may have stopped after sending to GitHub. Never auto-resend.
  if (state?.started) return Date.now() - state.started < 30000 ? 'sending' : 'manual'
  return state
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
    game.reported = {}
    for (const winner of winnerSeats(game.result)) {
      const {lines,reviewed} = points.byWinner[winner]
      game.automaticAwards[winner] = reviewed ? automatic(room.game,winner)
        : Object.fromEntries(lines.map(l => [l.key,l.count]))
      const status = reportStatus(room.game,winner)
      if (status) game.reported[winner] = status
    }
  }
  return {
    code: room.code, version: room.version, seat, host: room.host,
    names: room.seats.map(p => p?.name ?? null), bots, pollAfter,
    game, reporting: reportingMode(),
    settings: room.settings ?? { custom:false, values:{} },
    handValues: room.game?.overrides ?? {},
    score: points,
    ...(entered ? { token: room.seats[seat].token } : {}),
  }
}

// Record the result on the latest room version. Another player may have
// settled, edited a different winner or started the next hand during the POST.
async function finishReport(room, seat, winner, draft) {
  const {code,game,seats} = room
  const result = await publishIssue(draft)
  const report = result === 'manual' ? {draft,unconfirmed:true} : {number:result}
  for (let attempt = 0; attempt < 6; attempt++) {
    const previous = await read(code)
    if (!previous) return {error:'missing'}
    const current = JSON.parse(previous)
    if (current.seats[seat]?.token !== seats[seat].token) return {error:'expired'}
    if (current.game?.number !== game.number) return {...view(current,seat),report}
    current.game.reported[winner] = result
    current.version++
    if (await save(code,previous,current)) return {...view(current,seat),report}
  }
  return {error:'busy'}
}

export async function command(input) {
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
    let draft, publish
    // Rooms created before automatic Ding discards used a bot-only timer.
    if (room.botAt) {
      room.autoAt = room.botAt
      delete room.botAt
    }
    const { seats, game, host } = room
    if (host === -1) return { error: 'missing' }
    const move = game?.move
    let seat = seats.findIndex(p => p && !p.bot && p.token === token)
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
    } else if (action === 'score' || action === 'settle' || action === 'review' || action === 'report') {
      const report = action === 'report'
      if (!game?.result || input.version !== room.version ||
          ((!report || input.apply) && (seat !== host || game.settled))) {
        return { error: 'stale' }
      }
      if (action === 'settle') {
        game.settled = true
      } else {
        const winners = winnerSeats(game.result)
        const winner = input.winner ?? (winners.length === 1 ? winners[0] : undefined)
        if (!winners.includes(winner)) return { error:'invalid' }
        if (report) {
          if (input.number !== game.number || input.winner !== winner) return {error:'stale'}
          if (typeof input.apply !== 'boolean' || typeof input.publish !== 'boolean' ||
              !validEntries(input.awards,8)) return {error:'invalid'}
          const state = reportStatus(game,winner)
          if (state && state !== 'manual') return {error:'reported'}
          draft = buildReport(game,winner,input.awards)
          if (!draft) return {error:'unchanged'}
          publish = input.publish && !state && reportingMode() === 'automatic'
          if (publish) {
            game.reported ??= {}
            game.reported[winner] = {started:Date.now()}
          } else if (!input.apply) return {...view(room,seat),report:{draft}}
        }
        if ((!report || input.apply) && !editWinner(game,winner,input)) {
          return {error:'invalid'}
        }
      }
    } else if (action === 'start') {
      if (seat !== host || seats.includes(null) || (game && !game.result) || input.version !== room.version) {
        return { error: 'stale' }
      }
      const rotate = game?.result.type === 'win' && !winnerSeats(game.result).includes(game.dealer)
      const dealer = game ? (game.dealer + Number(rotate)) % 4 : host
      room.ledger = game ? score(room.ledger, game).ledger : emptyLedger()
      const {oneRob,missingWithHonors,exchangeMode} = room.settings ?? {}
      room.game = deal(dealer, room.version + 1, {oneRob,missingWithHonors,exchangeMode})
      room.game.overrides = room.settings?.custom ? room.settings.values : {}
    } else if (!game || !play(game, seat, input)) {
      return { error: 'stale' }
    }
    const scheduled = room.game && (autoDiscard(room.game) || activeBots(room).length)
    if (!scheduled) delete room.autoAt
    else if (!room.autoAt || room.game.move !== move) room.autoAt = Date.now() + movePause
    room.version++
    if (await save(code, previous, room)) {
      if (publish) return finishReport(room,seat,input.winner,draft)
      if (draft) return {...view(room,seat),report:{draft}}
      return action === 'leave' ? { left: true } : view(room, seat, entering)
    }
  }
  return { error: 'busy' }
}
