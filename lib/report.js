import { entries, fanByKey } from '../public/fan.js'
import { completedDiscards } from './game.js'
import { automatic } from './patterns.js'
import { completeHand, winnerSeats } from './results.js'

const face = tile => tile < 27 ? (tile%9+1) + 'mps'[Math.floor(tile/9)] :
  tile < 34 ? (tile-26)+'z' : '春夏秋冬梅蘭菊竹'[tile-34]
const tiles = list => list.map(face).join(' ') || '-'

// Only the reported winner's hand is included. Build public information
// field by field so new room data can never accidentally enter an issue.
function handDetails(game, winner) {
  const { players, result, dealer, replacements } = game
  const wind = seat => 'ESWN'[(seat-dealer+4)%4]
  const player = players[winner]
  const hand = completeHand(game,winner)
  const source = result.flower ? fanByKey[result.flower].zh + ' from ' + wind(result.from) :
    result.from === winner ? 'Self-draw' : (result.rob ? 'Robbed kong from ' : 'Discard from ') + wind(result.from)
  const publicRows = players.map((p,i) => {
    const melds = p.melds.map(m => m.type === 'concealed' && i !== winner
      ? 'concealed kong' : m.type+' ['+tiles(m.tiles)+']')
    const ding = p.ding ? 'Ding'+(p.dingIndex == null ? '' : ' at discard '+(p.dingIndex+1)) : '-'
    return [wind(i),tiles(p.discards),melds.join(' ') || '-',tiles(p.flowers),ding].join(' | ')
  })
  const history = completedDiscards(game)?.map(({seat,tile,ding,claim}) =>
    [wind(seat)+'-'+face(tile), ding && 'ding', claim].filter(Boolean).join('/'))
  return [
    '## Winning hand · 食糊',
    ...(game.round ? [`Round ${'ESWN'[game.round.wind]}${game.round.hand} · Dealer repeats ${game.round.repeats}`] : []),
    `Reported seat **${wind(winner)}** · Winners ${winnerSeats(result).map(wind).join(', ')} · ${source}`,
    '',
    `Hand \`${tiles(hand.slice(0,-1))}\` + ${result.flower ? 'replacement' : 'winning tile'} \`${face(hand.at(-1))}\``,
    '',
    'm 萬 / p 筒 / s 索 / z 東南西北中發白 (1–7)',
    '',
    'Seat | River | Melds | Flowers | Declaration',
    '---|---|---|---|---',
    ...publicRows,
    '',
    ...(history?.length ? ['Discard order (seat-tile/declaration/claim)', '', '`'+history.join(' ')+'`', ''] : []),
    `- Discards ${game.discardCount ?? '-'} / Wall remaining ${game.wall?.length ?? '-'} / Interrupted ${!!game.interrupted}`,
    `- Replacements · Kongs ${replacements?.kongs ?? 0} / Flowers ${replacements?.flowers ?? 0}`,
    `- Early Ding ${!!player.earlyDing} / One shot through discard ${player.oneShotUntil ?? (player.oneShot ? 'active' : '-')}`,
    `- 缺一門 with honors ${!!game.missingWithHonors} / 一搶七 ${game.oneRob !== false}`,
  ].join('\n')
}

export function buildReport(game, winner, correctedAwards) {
  if (!winnerSeats(game.result).includes(winner)) throw new Error('Invalid report winner')
  const original = automatic(game,winner)
  const rows = entries.map(e => ({
    ...e, unit:game.overrides?.[e.key] ?? e.value,
    before:original[e.key] ?? 0, after:correctedAwards[e.key] ?? 0,
  }))
  const counted = rows.filter(r => r.before || r.after)
  const changes = counted.filter(r => r.before !== r.after)
  if (!changes.length) return null
  const unchanged = counted.filter(r => r.before === r.after)
  const total = col => counted.reduce((n,r) => n + r[col]*r.unit,0)
  const title = 'Scoring · 計番 · ' + changes.slice(0,3).map(r => r.zh).join(' / ')
  const summary = `Automatic **${total('before')} fan** → Player correction **${total('after')} fan** (before base and extra fan)`
  // Even overrides outside the winning breakdown may affect which grouping wins.
  const other = rows.filter(r => !r.before && !r.after && r.unit !== r.value)
  const context = handDetails(game,winner)
  const table = compact => [
    summary,
    '',
    ...(compact ? [
      'Fan key / unit / automatic count / corrected count',
      '```',
      ...counted.map(r => [r.key,r.unit,r.before,r.after].join(' ')),
      '```',
    ] : [
      'Fan · 牌型 | Unit | Automatic count | Corrected count',
      '---|---:|---:|---:',
      ...[...changes,...unchanged].map(r =>
        `${r.zh} · ${r.en} | ${r.unit}${r.unit === r.value ? '' : ' (custom)'} | ${r.before} | ${r.before === r.after ? r.after : '**'+r.after+'**'}`),
    ]),
    ...(other.length ? ['', 'Other custom values', '`'+other.map(r=>r.key+'='+r.unit).join(' ')+'`'] : []),
    '',
    context,
  ].join('\n')
  let body = table(false)
  // Leave room in the GitHub draft URL for the repository path.
  if (new URLSearchParams({title,body}).toString().length > 7000) body = table(true)
  return {title,body}
}
