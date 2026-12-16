import { randomBytes, randomInt } from 'node:crypto'
import { deal, play, tableView } from './game.js'
import { read, save } from './store.js'
import { emptyLedger, score } from './score.js'
import { winnerSeats } from './results.js'
import { fanByKey } from '../public/fan.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function validEntries(entries, max) {
  return entries && typeof entries === 'object' && !Array.isArray(entries) &&
    Object.entries(entries).every(([key,n]) => Object.hasOwn(fanByKey,key) &&
      Number.isInteger(n) && n >= 0 && n <= max)
}

function member(name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 18 || /[\p{Cc}\p{Cf}]/u.test(name)) return null
  return { name: name.trim(), token: randomBytes(32).toString('hex') }
}

function view(room, seat, entered = false) {
  return {
    code: room.code, version: room.version, seat, host: room.host,
    names: room.seats.map(p => p?.name ?? null),
    game: room.game && tableView(room.game, seat),
    settings: room.settings ?? { custom:false, values:{} },
    handValues: room.game?.overrides ?? {},
    score: room.game && score(room.ledger, room.game),
    ...(entered ? { token: room.seats[seat].token } : {}),
  }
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
    const { seats, game, host } = room
    if (host === -1) return { error: 'missing' }
    let seat = seats.findIndex(p => p && p.token === token)
    if (action === 'join') {
      seat = seats.indexOf(null)
      if (seat < 0) return { error: 'full' }
      if (seats.some(p => p?.name.toLowerCase() === guest.name.toLowerCase())) return { error: 'duplicate' }
      seats[seat] = guest
    } else if (seat < 0) {
      return { error: 'expired' }
    } else if (action === 'read') {
      return view(room, seat)
    } else if (action === 'leave' || action === 'remove') {
      const target = action === 'leave' ? seat : input.target
      if (action === 'remove' && (seat !== host || target === host || !Number.isInteger(target) ||
          !seats[target] || input.version !== room.version)) return { error: 'stale' }
      seats[target] = null
      if (target === host) room.host = seats.findIndex(Boolean)
      room.game = null
      room.ledger = null
    } else if (action === 'settings') {
      if (seat !== host || (game && !game.result) || input.version !== room.version) return { error:'stale' }
      if (typeof input.custom !== 'boolean' || !validEntries(input.values,9999)) return { error:'invalid' }
      const oneRob = input.oneRob ?? room.settings?.oneRob ?? true
      if (typeof oneRob !== 'boolean') return { error:'invalid' }
      const values = Object.fromEntries(Object.entries(input.values).filter(([key,n]) => n !== fanByKey[key].value))
      room.settings = {custom:input.custom,values,...(oneRob ? {} : {oneRob})}
    } else if (action === 'score' || action === 'settle' || action === 'review') {
      if (seat !== host || !game?.result || game.settled || input.version !== room.version) {
        return { error: 'stale' }
      }
      if (action === 'settle') {
        game.settled = true
      } else {
        const winners = winnerSeats(game.result)
        const winner = input.winner ?? (winners.length === 1 ? winners[0] : undefined)
        if (!winners.includes(winner)) return { error:'invalid' }
        game.corrections ??= {}
        const edit = game.corrections[winner] ??= { awards:game.awards, extraFan:game.extraFan }
        if (action === 'score') {
          const extra = input.extraFan
          if (!Number.isInteger(extra) || extra < 0 || extra > 9999) return { error:'invalid' }
          edit.extraFan = extra
        } else if (input.awards === null) {
          delete edit.awards
        } else {
          if (!validEntries(input.awards,8)) return { error:'invalid' }
          edit.awards = Object.fromEntries(Object.entries(input.awards).filter(([,n]) => n > 0))
        }
      }
    } else if (action === 'start') {
      if (seat !== host || seats.includes(null) || (game && !game.result) || input.version !== room.version) {
        return { error: 'stale' }
      }
      const rotate = game?.result.type === 'win' && !winnerSeats(game.result).includes(game.dealer)
      const dealer = game ? (game.dealer + Number(rotate)) % 4 : host
      room.ledger = game ? score(room.ledger, game).ledger : emptyLedger()
      room.game = deal(dealer, room.version + 1, {oneRob:room.settings?.oneRob})
      room.game.overrides = room.settings?.custom ? room.settings.values : {}
    } else if (!game || !play(game, seat, input)) {
      return { error: 'stale' }
    }
    room.version++
    if (await save(code, previous, room)) {
      return action === 'leave' ? { left: true } : view(room, seat, entering)
    }
  }
  return { error: 'busy' }
}
