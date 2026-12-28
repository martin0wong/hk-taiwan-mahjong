// Pip positions on a three-by-three grid, in face order.
const pips = [[],[4],[2,6],[2,4,6],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]]

export function die(color, value, label) {
  const title = label ? `role="img" aria-label="${label} ${value}"` : ''
  return `<svg class="die ${color}" viewBox="0 0 30 30" ${title}>
    ${pips[value].map(n => `<circle cx="${7+n%3*8}" cy="${7+Math.floor(n/3)*8}" r="2.6"/>`).join('')}
  </svg>`
}

// Rotations to bring each face towards the camera. Opposite faces add to seven.
const angles = [null,[0,0],[-90,0],[0,-90],[0,90],[90,0],[0,180]]

function cube(color, value, previous) {
  const [x,y] = angles[value]
  const [fromX,fromY] = angles[previous ?? value]
  const faces = angles.slice(1).map(([a,b],i) =>
    `<span class="${value === i+1 ? 'upper' : 'side'}" style="transform:rotateY(${-b}deg) rotateX(${-a}deg) translateZ(calc(var(--die)/2))">${die(color+'-die',i+1)}</span>`
  ).join('')
  return `<div class="roller ${color}" data-value="${value}"
    style="--x:${x}deg;--y:${y}deg;--from-x:${fromX}deg;--from-y:${fromY}deg">
    <div class="bounce"><div class="cube">${faces}</div></div>
  </div>`
}

// Polls and language switches rebuild the table. Seek to the same point in
// the server's sequence instead of starting another throw on every render.
export function diceRoll({red,white,blue,rerolls = []}, elapsed) {
  const first = 1620
  const repeat = 1190
  const attempt = elapsed < first ? 0 : 1 + Math.floor((elapsed-first)/repeat)
  if (attempt > rerolls.length) return
  const time = attempt ? (elapsed-first)%repeat : elapsed
  const [r,w,b = blue] = rerolls[attempt] ?? [red,white,blue]
  const prior = rerolls[attempt-1]
  const duration = attempt ? repeat : first
  const html = `<div class="rolling-dice${attempt ? ' reroll' : ''}" aria-hidden="true"
    style="--elapsed:${-time}ms;--flight:${duration-500}ms">
    ${cube('red',r,prior?.[0])}${w ? cube('white',w,prior?.[1]) : ''}
    ${b ? cube('blue',b,prior?.[2]) : ''}
  </div>`
  const reroll = prior && prior[0]+prior[1]
  const lowBlue = prior?.[2] < 3 && reroll !== 5 && reroll !== 9 ? prior[2] : undefined
  return {html,remaining:duration-time,reroll,lowBlue}
}

export function stackPanel(info, turn, seat, picks, name, t, tiles) {
  const active = turn === seat
  const prompt = active ? t('Pick one from each stack','每家選一張') : name(turn) + t(' is picking',' 選牌中')
  return `<section class="exchange-panel stack-panel" aria-label="${t('Pick tiles','揀牌')}">
    <div class="roll">${die('red-die',info.red,t('Red','紅骰'))}<b>${prompt}</b></div>
    <div class="stacks">${info.stacks.map(({seat:owner,count},i) => `
      <div class="stack" role="group" aria-label="${name(owner)}">
        <strong>${name(owner)}</strong>
        <div>${Array.from({length:count},(_,j) =>
          `<button data-action="stack" data-stack="${i}" data-index="${j}" ${active ? '' : 'disabled'}
            aria-pressed="${active && picks[i] === j}" aria-label="${name(owner)} · ${j+1}/${count}">${tiles([null])}</button>`
        ).join('')}</div>
      </div>`).join('')}
    </div>
  </section>`
}

export function exchangePanel(info, seat, name, t, tiles, history = false) {
  const {red,white,blue,offset,received} = info
  const redDie = die('red-die',red,t('Red','紅骰'))
  const ready = received ? '' : `${info.ready.filter(Boolean).length}/4 ${t('ready','已選好')}`
  if (offset === null) {
    return `<section class="exchange-panel" aria-label="${t('Opening exchange','開局換牌')}">
      <div class="roll">${redDie}<b>${t('One from each player','每家取一張')}</b></div>
      ${received ? `<div class="exchange-row"><span>${t('Placed','放出')}</span><div>${tiles(info.sent)}</div></div>
        <div class="stacks">${info.sources.map((owner,i) =>
          `<div class="stack"><strong>${t('From ','來自 ')}${name(owner)}</strong>${tiles([received[i]])}</div>`
        ).join('')}</div>` :
        `<strong>${t('Put 3 tiles face down','放出三張暗牌')}</strong>
        <small>${t('Dealer picks first','莊家先揀')} · ${ready}</small>`}
    </section>`
  }
  const count = info.count ?? received.length
  const to = name((seat+offset)%4)
  const from = name((seat+4-offset)%4)
  const direction = [null,t('Right','下家'),t('Across','對家'),t('Left','上家')][offset]
  const amount = t(`${count} tiles`,`${count} 張`)
  const rows = data => `<div class="exchange-row"><span>${t('Sent to','交給')} ${to}</span><div>${tiles(data.sent)}</div></div>
    <div class="exchange-row"><span>${t('From','來自')} ${from}</span><div>${tiles(data.received)}</div></div>`
  const second = info.round === 2 || info.first
  return `<section class="exchange-panel" aria-label="${t('Opening exchange','開局換牌')}">
    <div class="roll">
      ${redDie}
      ${white ? `+ ${die('white-die',white,t('White','白骰'))}
      <b>= ${red+white} · ${direction}</b>
      <i></i>
      ${blue ? die('blue-die',blue,t('Blue','藍骰')) : t('Fixed','固定')}
      <b>${amount}</b>` : `<b>${offset === 1 ? t('3 from previous player','上家給你三張') : t('3 from next player','下家給你三張')}</b>`}
    </div>
    ${history && info.first ? `<strong>${t('First swap','第一次換牌')}</strong>${rows(info.first)}` : ''}
    ${second ? `<strong>${t('Second swap','第二次換牌')}</strong>` : ''}
    ${received ? rows(info) :
      `${info.previous ? `<div class="exchange-row"><span>${t('Just received','剛收到')}</span><div>${tiles(info.previous)}</div></div>` : ''}
      <strong>${t('Send to','交給')} ${to}</strong>
      <small>${t('Receive from','收牌來自')} ${from} · ${ready}</small>`}
  </section>`
}
