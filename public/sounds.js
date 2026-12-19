// Only compare public, confirmed changes. A vote can lose to a higher claim,
// and several players can respond to the same discard between two polls.
export function tableCues(previous, game, seat) {
  if (!game) return []
  const prompt = game.exchange?.ready ? !game.exchange.ready[seat] :
    game.options.length || (!game.claiming && !game.autoDiscard && game.turn === seat)
  if (!previous || previous.number !== game.number) {
    return prompt && !game.result ? ['turn'] : []
  }
  if (previous.result || previous.move === game.move) return []
  if (game.result) {
    const {type,winner,from} = game.result
    if (type === 'draw') return ['draw']
    return [winner === from ? 'self' : 'win']
  }

  const calls = []
  let discard = false
  for (const [i, player] of game.players.entries()) {
    const old = previous.players[i]
    if (player.ding && !old.ding) calls.push('ding')
    for (const [j, meld] of player.melds.entries()) {
      if (meld.type === old.melds[j]?.type) continue
      calls.push(meld.type === 'concealed' ? 'kong' : meld.type)
    }
    if (player.discards.length > old.discards.length) discard = true
  }
  if (calls.length) return calls
  if (discard) calls.push('discard')
  if (prompt) calls.push('turn')
  return calls
}

// One small file, with each sound starting on an 800 ms boundary.
const slots = ['discard','pung','chow','kong','ding','win','self','draw','turn']
let context, recording

// Browsers require a user gesture to start or resume audio.
export function unlockSound() {
  if (!window.AudioContext) return
  try {
    if (!context) {
      const ctx = context = new AudioContext()
      recording = fetch('/table.mp3')
        .then(response => response.arrayBuffer())
        .then(bytes => ctx.decodeAudioData(bytes))
        .catch(() => null)
    }
    if (context.state === 'suspended') context.resume().catch(() => {})
  } catch {
    // Audio is optional. Playback restrictions must never block a move.
  }
}

export function muteSound() {
  context?.close().catch(() => {})
  context = recording = undefined
}

export async function playCues(cues) {
  if (!context || !cues.length) return
  const ctx = context
  const buffer = await recording
  if (!buffer || ctx !== context || ctx.state !== 'running') return
  let start = ctx.currentTime
  for (const cue of cues) {
    const slot = slots.indexOf(cue)
    if (slot < 0) continue
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)
    if (cue === 'discard') source.playbackRate.value = .94 + Math.random() * .12
    source.start(start, slot * .8, .78)
    start += cue === 'discard' ? .14 : .52
  }
}
