// The score is a replay of this hand. Only announce new, immediate payments.
// A collection has three ledger rows but one animation at the receiving seat.
export function newTransfers(previous, current) {
  if (!previous || previous.code !== current.code || !current.game) return []
  const sameHand = previous.game?.number === current.game.number
  if (sameHand && previous.game.result) return []
  const start = sameHand ? previous.score.payments.length : 0
  const groups = []
  for (const {reason,amount,from,to} of current.score.payments.slice(start)) {
    if (!['chase','miss','jackpot','concealed','seasons','flowers'].includes(reason)) continue
    const last = groups.at(-1)
    if (to !== null && last?.reason === reason && last.to === to && last.amount === amount && !last.from.includes(from)) {
      last.from.push(from)
    } else {
      groups.push({reason,amount,from:[from],to})
    }
  }
  return groups
}

export function paymentReason(reason,t) {
  return {
    half: t('Reversal','踢半'), full: t('Settled','全結'), cut: t('Third pull','三口斬拉'), end: t('Closed','埋單'),
    chase: t('Chase','追齊'), miss: t('Missed chase','斷追'), jackpot: t('Self-draw','自摸'),
    concealed: t('Concealed kong','暗槓'), seasons: t('Four seasons','春夏秋冬'), flowers: t('Four flowers','梅蘭菊竹'),
  }[reason]
}

// Keep the overlay outside the table so a poll can redraw the hand mid-flight.
export function paymentDisplay(layer,t) {
  // A cached page may predate the overlay. Room sync must still work.
  if (!layer) return {clear(){},update(){}}
  const queue = []
  let timer

  function clear() {
    clearTimeout(timer)
    timer = undefined
    queue.length = 0
    layer.replaceChildren()
  }

  function show() {
    layer.replaceChildren()
    timer = undefined
    if (!queue.length) return
    const {from,to,reason,amount} = queue.shift()
    const title = paymentReason(reason,t)
    const total = amount * from.length
    const target = seat => document.querySelector(seat === null ? '.pot' : `[data-player="${seat}"]`)
    const account = seat => seat === null ? t('Jackpot','彩池') : target(seat).querySelector('strong').textContent
    const receipt = document.createElement('span')
    receipt.className = 'receipt'
    const payer = from.length === 3 ? t('Each opponent','其餘三家各') : account(from[0])
    receipt.textContent = `${title} · ${payer} −${amount} → ${account(to)} +${total}`
    layer.append(receipt)
    // The summary covers the seats. Show a single receipt there instead.
    if (!document.querySelector('.summary-layer')) {
      const box = layer.getBoundingClientRect()
      const rotated = getComputedStyle(document.body).transform !== 'none'
      function badge(seat,credit) {
        const node = target(seat)
        const rect = node.getBoundingClientRect()
        const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2
        // A portrait phone rotates the whole table by 90 degrees.
        const x = rotated ? cy-box.top : cx-box.left
        const y = rotated ? box.right-cx : cy-box.top
        const tag = document.createElement('b')
        tag.className = credit ? 'credit' : 'debit'
        tag.setAttribute('aria-hidden','true')
        tag.textContent = credit ? `${title} +${total}` : `−${amount}`
        layer.append(tag)
        let left = x-tag.offsetWidth/2
        let top = y-node.offsetHeight/2-tag.offsetHeight-3
        // Leave the far player's name, balance and hand visible below the header.
        if (node.classList.contains('top')) {
          left = x+node.offsetWidth/2+5
          top = y-tag.offsetHeight/2
        } else if (seat === null) {
          const far = document.querySelector('.player.top')
          left = Math.min(left,far.offsetLeft-far.offsetWidth/2-tag.offsetWidth-5)
          top = y+node.offsetHeight/2+3
        }
        tag.style.left = Math.max(4,Math.min(layer.clientWidth-tag.offsetWidth-4,left))+'px'
        tag.style.top = top+'px'
        return {x,y}
      }
      const end = badge(to,true)
      for (const seat of from) {
        const {x,y} = badge(seat,false)
        const coin = document.createElement('i')
        coin.style.left = x + 'px'
        coin.style.top = y + 'px'
        coin.style.setProperty('--dx',end.x-x+'px')
        coin.style.setProperty('--dy',end.y-y+'px')
        layer.append(coin)
      }
    }
    timer = setTimeout(show,1800)
  }

  function update(previous,current) {
    if (!current.game || current.game.number !== previous?.game?.number) clear()
    queue.push(...newTransfers(previous,current))
    if (!timer && queue.length) show()
  }
  return {clear,update}
}
