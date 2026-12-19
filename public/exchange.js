// Pip positions on a three-by-three grid, in face order.
const pips = [[],[4],[2,6],[2,4,6],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]]

function die(color, value, label) {
  return `<svg class="die ${color}" viewBox="0 0 30 30" role="img" aria-label="${label} ${value}">
    ${pips[value].map(n => `<circle cx="${7+n%3*8}" cy="${7+Math.floor(n/3)*8}" r="2.6"/>`).join('')}
  </svg>`
}

export function exchangePanel(info, seat, name, t, tiles) {
  const {red,white,blue,offset,received} = info
  const count = info.count ?? received.length
  const to = name((seat+offset)%4)
  const from = name((seat+4-offset)%4)
  const direction = [null,t('Right','下家'),t('Across','對家'),t('Left','上家')][offset]
  const amount = t(`${count} tile${count===1?'':'s'}`,`${count} 張`)
  return `<section class="exchange-panel" aria-label="${t('Opening exchange','開局換牌')}">
    <div class="roll">
      ${die('red-die',red,t('Red','紅骰'))} + ${die('white-die',white,t('White','白骰'))}
      <b>= ${red+white} · ${direction}</b>
      <i></i>
      ${blue ? die('blue-die',blue,t('Blue','藍骰')) : t('Fixed','固定')}
      <b>${amount}</b>
    </div>
    ${received ? `<div class="exchange-row"><span>${t('Sent to','交給')} ${to}</span><div>${tiles(info.sent)}</div></div>
      <div class="exchange-row"><span>${t('From','來自')} ${from}</span><div>${tiles(received)}</div></div>` :
      `<strong>${t('Send to','交給')} ${to}</strong>
      <small>${t('Receive from','收牌來自')} ${from} · ${info.ready.filter(Boolean).length}/4 ${t('ready','已選好')}</small>`}
  </section>`
}
