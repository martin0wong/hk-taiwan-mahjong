import { fanByKey } from './fan.js'
import { openEditor, openHandEditor, exchangeSelector } from './editor.js'
import { icon, tile, label } from './art.js'
import { tableCues, unlockSound, playCues, muteSound } from './sounds.js'
import { bindHandInput } from './hand-input.js'
import { unseenTiles } from './unseen.js'
import { die, diceRoll, exchangePanel, stackPanel } from './exchange.js'
import { paymentDisplay, paymentReason } from './payments.js'

const header = document.querySelector('header')
const main = document.querySelector('main')
const dialog = document.querySelector('dialog')
const toast = document.querySelector('#toast')
const invite = new URLSearchParams(location.search).get('room')?.toUpperCase()
let zh = localStorage.language === 'zh'
let sound = localStorage.sound !== 'off'
let room, timer, toastTimer, session
let sending = false
let syncAfterSend = false
let choosingDing = false
const exchangeSlots = new Set()
let stackPicks = []
let showExchange = false
let rollStartedAt, rolling, rollTimer
let offline = false
let pendingRead
let reports = {}
const t = (en, tc) => zh ? tc : en
const transfers = paymentDisplay(document.querySelector('#transfers'),t)
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const name = (i,table = room) => escape(table.bots?.[i] && zh ? table.names[i].replace('Bot ','電腦 ') : table.names[i])
const wind = i => '東南西北'[(i - (room.game?.dealer ?? room.seatRoll?.east ?? room.host) + 4) % 4]
const position = i => ['bottom','right','top','left'][(i-room.seat+4)%4]
const button = (action, text, style = '', attrs = '') =>
  `<button class="${style}" data-action="${action}" ${attrs}>${text}</button>`
const gameName = () => t('HK Taiwan Mahjong','港式台牌')
const createText = () => t('Create room','開設房間')
const joinText = () => t('Join room','加入房間')
const rulesText = () => t('How to play','玩法說明')
const leaveText = () => t('Leave room','離開房間')
const closeText = () => t('Close','關閉')

function notify(message) {
  clearTimeout(toastTimer)
  toast.textContent = message
  toastTimer = setTimeout(() => toast.textContent = '', 3300)
}

function roundIndicator({wind,hand,repeats}) {
  const label = t(['East','South','West','North'][wind] + ' ' + hand, '東南西北'[wind] + '一二三四'[hand-1] + '局')
  const streak = t('Repeat ' + repeats,'連' + repeats + '拉' + repeats)
  return `<b class="round-indicator" aria-live="polite">${label}${repeats ? `<small>${streak}</small>` : ''}</b>`
}

function nav() {
  document.documentElement.lang = zh ? 'zh-Hant' : 'en'
  const playing = room?.game
  const pot = room?.score?.ledger.jackpot
  const toggle = sound ? t('Mute sound','靜音') : t('Enable sound','開啟聲音')
  header.innerHTML = `<div class="brand"><img src="/mahjong.svg" alt="">${gameName()}</div>
    ${playing ? `<div class="bar">
      ${playing.round ? roundIndicator(playing.round) : ''}
      ${button('code',`<b>${room.code}</b>` + icon('copy'),'plain',`title="${t('Copy code','複製編號')}" aria-label="${t('Copy code','複製編號')} ${room.code}"`)}
      ${button('ledger',icon('ledger') + t('Points','分數') + '<span>· 拉數</span>' +
        (pot ? `<b class="pot">${t('Jackpot','彩池')} ${pot}</b>` : ''),'plain')}
    </div>` : ''}
    <nav>
      ${button('rules',icon('book') + `<span>${rulesText()}</span>`, 'plain', `aria-label="${rulesText()}"`)}
      <i></i>
      ${button('language',icon('globe') + t('繁中','EN'),'plain')}
      ${button('sound', icon(sound ? 'sound' : 'muted'), 'circle', `aria-label="${toggle}" title="${toggle}"`)}
      ${playing ? button('leave',icon('leave') + `<span>${leaveText()}</span>`,'plain',`aria-label="${leaveText()}"`) : ''}
    </nav>`
}

function home() {
  return `<section class="intro">
    <img class="emblem" src="/emblem.svg" alt="">
    <div class="kicker"><i></i>${t('港式台牌','HK TAIWAN MAHJONG')}<i></i></div>
    <h1>${gameName()}</h1>
    <div class="facts">
      <span>${icon('people')}${t('4 players','四人')}</span>
      <span>${icon('tile')}${t('16 tiles','十六張')}</span>
      <span>${icon('lock')}${t('Private rooms','私人房間')}</span>
    </div>
    <div class="entry">
      ${button('create', icon('plus') + createText(), 'primary')}
      ${button('join', icon('join') + joinText(), 'secondary')}
    </div>
  </section>`
}

function modal(title, content) {
  dialog.innerHTML = `${button('close', icon('close'), 'close plain', `aria-label="${closeText()}"`)}
    <h2 id="dialog-title">${title}</h2>${content}`
  dialog.showModal()
}

function entryForm(join, code = '') {
  modal(join ? joinText() : createText(), `<form>
      <label>${t('Your nickname','暱稱')}
        <input name="name" value="${escape(sessionStorage.nickname || '')}" required autofocus maxlength="18" autocomplete="nickname" placeholder="${t('Enter your name','輸入暱稱')}">
      </label>
      ${join ? `<label>${t('Room code','房間編號')}
        <input name="code" value="${escape(code.slice(0,6))}" required minlength="6" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="ABC234">
      </label>` : `<p>${t('Invite friends or add bots to fill the other three seats.','開房後，邀請朋友或加入電腦玩家補位。')}</p>`}
      <div class="error" role="alert"></div>
      <button class="primary" type="submit">${join ? joinText() : createText()}</button>
    </form>`)
}

function rules() {
  modal(rulesText(), `<div class="rules">
    <h3>${t('Gather four players','四人開局')}</h3>
    <p>${t('Share the room code or link with friends. The host can fill empty seats with bots and change their difficulty between hands. Once all four seats are filled, the host rolls three dice starting from the host to assign East, then South, West and North counterclockwise. Refresh this tab to reconnect.','開房後，分享編號或連結給朋友。房主可加入電腦玩家補位，每鋪之間可調整難度。齊人後，房主擲三粒骰，由房主起數點數決定東家，再逆時針編配南、西、北位。在同一分頁重新整理即可重新連線。')}</p>
    <h3>${t('Build five sets and a pair','五組面子加一對眼')}</h3>
    <p>${t('Make a run of three consecutive numbers in one suit, three matching tiles, or a kong of four. Winds and dragons cannot form runs.','同一花色的連續三張為順子，三張相同為刻子，四張相同可開槓。字牌不能組成順子。')}</p>
    <div class="examples">${[[0,1,2],[13,13,13],[31,31]].map(group => `<div>${group.map(v => tile(v,zh)).join('')}</div>`).join('')}</div>
    <h3>${t('Opening exchange','開局換牌')}</h3>
    <p>${t('The host can enable an exchange before East draws. Choose three tiles, or as many as the blue die shows. Flowers stay with you. Tap again to deselect. Confirm locks your choice.','房主可開啟換牌，莊家摸牌前四家一起換。選三張，或按藍骰點數選三至六張。可選不同花色，花牌不能換。再按一次取消選擇，確認後鎖定。')}</p>
    <p>${t('Fixed three · Roll one die. On 1 or 6, put three tiles face down. Starting with the dealer, take turns picking one tile from each other player’s stack. On 2 or 4, receive three from the previous player. On 3 or 5, receive three from the next player.','固定換三張只擲一粒骰。擲出 1 或 6，各家放出三張暗牌，由莊家開始依次從其餘三家各揀一張。擲出 2 或 4 收上家三張，3 或 5 收下家三張。')}</p>
    <p>${t('Three dice · Reroll all three if blue shows 1 or 2, or red + white totals 5 or 9. Send 2/6/10 to the right, 3/7/11 across, and 4/8/12 to the left. Swap as many tiles as blue shows. On 3 or 4, the dealer may call one more swap with the same count and direction after seeing the first exchange.','三骰換牌按藍骰點數換牌。藍骰出 1 或 2，或紅白骰合計 5 或 9，三粒骰全部重擲。紅白骰合計 2、6、10 給下家，3、7、11 給對家，4、8、12 給上家。藍骰出 3 或 4，莊家收牌後可決定按原方向及張數再換一次，最多兩次。')}</p>
    <h3>${t('Draw and discard','摸牌與打牌')}</h3>
    <p>${t('Each player gets 16 tiles. East draws first, then play moves counterclockwise. Hover or slide a finger across your hand to highlight matching discards in blue, even between turns. Lifting after a swipe keeps the tile in your hand. Click or tap once to discard.','每人十六張，東家先摸，逆時針輪流摸打。移動滑鼠或用手指在手牌上滑動，四家牌河中的同款牌會亮起藍光，未輪到你也能查看。滑動後放手不會出牌。按一下或輕觸一下即打出。')}</p>
    <h3>${t('Claim or pass','上、碰、槓、食糊')}</h3>
    <p>${t('Only the next player can chow. A win beats a pung or kong, which beat a chow. A kong draws a replacement. Two or three players can win on one discard or rob the same added kong. Each gets the matching bonus. The payer owes each winner separately.','只有下家可以上牌。食糊優先，其次碰或槓，最後上牌。開槓後補牌。同一張出銃牌或加槓牌可一炮雙響或三響。每位贏家各加相應番數，由同一家分別付款。')}</p>
    <h3>${t('Flower steals · 搶花','搶花與相公')}</h3>
    <p>${t('With six flowers against one, draw the last flower to claim 七搶一. If another player already has seven, you can take their seven with the last flower (一搶七) when enabled. Revealing it instead gives them 七搶一. The loser pays the winner. The winner must draw a replacement to reach 17 tiles. An empty wall means a draw.','你有六花、另一家有一花，摸到尾花可七搶一。若另一家已有七花，你摸到尾花可一搶七（房主可關閉）。直接亮花會被對方七搶一。被搶者單獨付款。贏家須補足十七張，無牌可補就流局。')}</p>
    <p>${t('Flowers normally replace automatically. When one seat has all six or seven exposed flowers, you may be offered Hide. This keeps the flower private. You can only draw and discard for the rest of this hand and can still lose points.','一般自動補花。當六或七張已亮的花都在同一家，摸花時可選「藏花」。花留在暗手，今鋪相公，只能摸打，不能食糊，仍要付分。')}</p>
    <h3>${t('Declare ready · 叮','叮')}</h3>
    <p>${t('Press Ding to highlight eligible discards. Hover, focus or slide across them to see your waits privately. Each count starts at four and subtracts copies in your hand, discards and visible sets. Other players may hold unseen copies.','按「叮」後，可打出的牌會亮起。移動滑鼠、用鍵盤選牌或在手牌上滑動，即可私下預覽叫糊牌。每款由四張扣除自己手牌、牌河及可見面子中的張數，未見的牌可能在別人手上。')}</p>
    <p>${t('Click or tap a highlighted tile once to discard and declare. Cancel or press Escape to return to normal play. After Ding, hover over or tap the gold ! on the right to check your waits and unseen counts. Non-winning draws discard automatically. On a winning draw, choose Win or discard the draw to pass. Flower decisions still pause play. No more chows, pungs or kongs.','點一下亮起的牌即打出並叮。按「取消」或 Esc 可返回正常出牌。叮後，將滑鼠移到右方金色「！」或輕觸一下，即可查看叫糊牌及未見張數。叮後不能轉章或上碰槓。摸到叫糊牌可選擇自摸或打出過水，其餘普通牌會自動打出。需要決定如何處理花牌時仍會暫停。')}</p>
    <p>${t('One shot lasts through your first draw after Ding. A chow, pung, kong or your next discard ends it. Win on the discard used to declare Ding to earn 食聽牌.','一發有效至叮後首次摸牌，上碰槓或自己再打牌即失效。只有食糊牌是對方宣告叮時打出的那一張，才計「食聽牌」。')}</p>
    <p>${t('A Ding self-draw scores 10 by default. If you qualify for concealed self-draw after Ding, you earn 10 for the draw and 5 for Ding.','聽牌自摸預設計 10 番。叮後如符合門前清自摸，則計門前清自摸 10 番加聽牌 5 番。')}</p>
    <h3>${t('Chase · 追牌','追牌與彩池')}</h3>
    <p>${t('Four seats in order must discard the same tile. The opener sets the stake at 5 for ones, nines and honors, or 15 for ranks 2–8. Each follower who discards the fresh draw doubles it. A held copy keeps the current stake. A claim or kong breaks the run.','四家依次打出同一款牌。首家打么九或字牌起追 5 分，中張（二至八）起追 15 分。跟打剛摸到的牌，每次翻倍；打手上的牌則維持原數。上碰槓會中斷追牌。')}</p>
    <p>${t('Four matches charge the opener the final stake. If the fourth player discards a different tile, they pay the current stake. The points go straight into the jackpot. The next self-drawn win takes the whole pot.','四家追齊，首家付最終追牌分。第四家若打出其他牌，則由第四家付當時的追牌分。分數即時扣入彩池，下次自摸獨收全池。')}</p>
    <p>${t('Each opponent pays you 5 immediately for a concealed kong or all four seasons. If you reveal all four flowers first, each opponent pays you 1 now and another 5 if you complete the seasons later. Seasons first means no later flower payment. These payments and chase deposits stay outside pulls.','暗槓或亮齊一台花（春夏秋冬），即收三家各 5 分。先齊一台草（梅蘭菊竹）收各 1 分，之後再齊一台花可再收各 5 分。先齊一台花，之後齊一台草不再收分。以上收付及追牌均不計入拉數。')}</p>
    <h3>${t('Scoring · 拉數','計分及拉數')}</h3>
    <p>${t('Seven pairs with a pung, thirteen orphans and sixteen unconnected are also valid. Each payer owes the base plus fan. Self-draw charges each opponent. The host can review awards before redealing.','哩咕哩咕、十三么及十六不搭亦可食糊。每家付底分加番數，自摸三家各付。房主可在下一鋪前核對牌型。')}</p>
    <p>${t('The base starts at 5. A dealer win or draw repeats the round and adds 10 to the base for payments to or from the dealer. On a non-dealer self-draw only the dealer pays more. When the dealer changes, the base resets and the round advances.','每台 5 分，莊家食糊或流局即連莊，局數不變。連幾拉幾，莊家收付的底分由 5 起，每連一次加 10。閒家自摸，只有莊家多付。過莊後底分回到 5，局數推進。')}</p>
    ${settingsButton()}
    <p>${t('Beat the same player again and add 1.5 times their previous balance, rounded up. A direct reversal halves the old balance, rounded down. Old pulls between co-winners settle in full. Draws preserve pulls. Three pulls settle automatically.','再食同一家，舊數乘 1.5 向上取整，再加今鋪。反食或自摸，舊數踢半向下取整。轉贏家時其餘舊數全結，同一贏家食另一家則舊數不變。多響贏家之間的舊數全結。流局照拉，三口自動斬拉。')}</p>
    </div>`)
}

function settingsButton() {
  const label = room?.settings?.custom ? t('Custom scores','自訂番數') : t('Scoring table','番數表')
  const edit = room && room.host === room.seat && (!room.game || room.game.result)
  return button('settings',icon('book') + label + (edit ? t(' · Advanced',' · 進階設定') : ''),'plain settings')
}

function botLevel(i) {
  const level = room.bots?.[i]
  const labels = {easy:t('Easy','簡單'), medium:t('Medium','中等'), hard:t('Hard','困難')}
  if (room.seat !== room.host) return level ? `<small>${labels[level]}</small>` : ''
  const label = level ? name(i) + t(' difficulty',' 難度') : t('Add bot','加入電腦')
  const seatName = room.game || (room.seatRoll && !rolling) ? wind(i) : t('Seat ' + (i+1),'座位 ' + (i+1))
  return `<select class="bot-level" data-index="${i}" aria-label="${seatName} · ${label}">
    ${level ? '' : `<option disabled selected value="">＋ ${label}</option>`}
    ${Object.entries(labels).map(([key,text]) =>
      `<option value="${key}" ${key === level ? 'selected' : ''}>${text}</option>`).join('')}
  </select>`
}

function seatRollPanel(rolled) {
  if (rolling) return `<div class="seat-roll" role="status">
    <div class="seat-roll-stage">${rolling.html}</div>
    <small>${t('Rolling three dice for winds…','擲三粒骰決定風位…')}</small>
  </div>`
  return `<div class="seat-roll" role="status">
    <div class="roll">
      ${die('red-die',rolled.red,t('Red','紅骰'))}
      ${die('white-die',rolled.white,t('White','白骰'))}
      ${die('blue-die',rolled.blue,t('Blue','藍骰'))}
      <b>= ${rolled.total}</b>
    </div>
    <small>${t(`Count ${rolled.total} from ${name(rolled.host)} → ${name(rolled.east)} is East`,
      `由 ${name(rolled.host)} 起數 ${rolled.total} → ${name(rolled.east)} 為東`)}</small>
  </div>`
}

function lobby() {
  const host = room.seat === room.host
  const count = room.names.filter(Boolean).length
  const rolled = room.seatRoll
  const assigned = rolled && !rolling
  return `<section class="panel lobby">
    <h2>${t('Private room','私人房間')}</h2>
    <div class="invite">
      ${button('code', room.code + icon('copy'),'plain code', `title="${t('Copy code','複製編號')}"`)}
      ${button('link',icon('link') + t('Copy link','複製連結'),'secondary small')}
    </div>
    <div class="player-count">${t('Players','玩家')} <b>${count} / 4</b></div>
    ${room.names.map((player,i) => `<div class="seat${assigned && i === rolled.east ? ' east' : ''}">
        ${assigned
          ? `<b class="wind">${wind(i)}</b>`
          : `<b class="wind unset" aria-label="${t('Seat '+(i+1),'座位 '+(i+1))}">${i+1}</b>`}
        ${player ? `<strong>${name(i)}</strong>${room.seat === i ? t('(you)','（你）') : ''}
        ${room.bots?.[i] ? botLevel(i) : ''}
        ${i === room.host ? `<small>${t('Host','房主')}</small>` : host ? removeButton(i) : ''}`
        : `<span>${t('Open seat','空位')}</span>${botLevel(i)}`}
      </div>`).join('')}
    ${rolled ? seatRollPanel(rolled) : ''}
    ${exchangeSelector(t,room.settings?.exchangeMode,host)}
    ${settingsButton()}
    ${!rolled
      ? host
        ? button('roll',t('Roll for winds','擲骰執位'),'primary wide',count < 4 ? 'disabled' : '')
        : `<p>${count < 4 ? t('Waiting for players…','等待玩家加入…') : t('Waiting for the host to roll for winds…','等待房主擲骰執位…')}</p>`
      : host
        ? button('start',t('Start game','開始遊戲'),'primary wide',rolling ? 'disabled' : '')
        : `<p>${t('Waiting for the host to start…','等待房主開始…')}</p>`}
    ${button('leave',icon('leave') + leaveText(),'plain leave')}
  </section>`
}

function removeButton(i) {
  return button('remove', icon('close'), 'plain remove', `data-index="${i}" aria-label="${t('Remove','移除')} ${name(i)}"`)
}

function tiles(list) {
  return list.map(v => tile(v,zh)).join('')
}

function concealedRow(count, drawn) {
  const label = t(`${count} concealed tiles`, `${count} 張暗牌`)
  return `<div class="concealed${drawn ? ' has-draw' : ''}" role="img" aria-label="${label}">
    ${tile(null,zh).repeat(count)}
  </div>`
}

function playerLabel(player,i) {
  const total = room.score.totals[i]
  const g = room.game
  return `<div data-player="${i}" class="player ${position(i)}${!g.result && i === g.turn && !g.claiming && !g.exchange?.ready ? ' active' : ''}">
    <b class="wind">${wind(i)}</b>
    <div class="identity">
      <strong title="${name(i)}">${name(i)}</strong>
      <small><span title="${total} ${t('pts','分')}">${total > 0 ? '+' : ''}${total} ${t('pts','分')}</span>
        ${player.ding ? '<b class="ding-badge">叮</b>' : ''}
        ${!rolling && g.exchange?.ready?.[i] ? `<b class="ding-badge" aria-label="${t('Ready','已選好')}">✓</b>` : ''}
        ${i === room.seat && g.dead ? '<b class="ding-badge">相公</b>' : ''}
      </small>
    </div>
    ${!g.result && i !== room.seat && room.seat === room.host ? removeButton(i) : ''}
  </div>`
}

function melds(player) {
  return player.melds.map(m => `<div class="meld">${tiles(m.tiles ?? Array(4).fill(null))}</div>`).join('')
}

function seatView(player,i) {
  const g = room.game
  const drawn = i === g.turn && g.drawn && !g.claiming
  // Reserve the draw gap and the space between exposed groups in tile widths.
  const size = player.count + (drawn ? .38 : 0) +
    player.melds.reduce((n,m) => n + (m.tiles?.length ?? 4) + .24,0) +
    (player.flowers.length ? .24 + player.flowers.length * .85 : 0)
  return `<div class="place ${position(i)}">
    ${i === room.seat ? '' : `<div class="rail" style="--scale:${Math.min(1,18/size)}">
      ${melds(player)}
      ${concealedRow(player.count,drawn)}
      ${player.flowers.length ? `<div class="flowers">${tiles(player.flowers)}</div>` : ''}
    </div>`}
    <div class="discards">${player.discards.map((v,j) => tile(v,zh,
      (j === player.dingIndex ? 'declared ' : '') +
      (!g.result && i === g.last?.seat && j === player.discards.length-1 ? 'latest' : ''))).join('')}</div>
  </div>`
}

function compass(g) {
  return `<div class="compass">
    ${g.players.map((_,i) => `<b class="${position(i)}${!g.result && i === g.turn && !g.claiming ? ' active' : ''}">${wind(i)}</b>`).join('')}
    <strong>${g.remaining}</strong><small>${t('Tiles left','剩餘張數')}</small>
  </div>`
}

function canDiscard() {
  const g = room.game
  return !g.result && !g.exchange && !showExchange && !g.claiming && !g.decidingFlower && room.seat === g.turn
}

function turnHint() {
  const g = room.game
  if (g.autoDiscard) return t('Ding · Auto-discarding the draw','已叮 · 自動出牌')
  if (g.chase?.count === 3) return t(`Other tile costs ${g.chase.amount}`,`打別張付 ${g.chase.amount} 分`)
  if (g.dead) return t('Dead hand · Discard a tile','相公 · 請打牌')
  if (g.players[room.seat].ding) return t('Ding · Win or discard to pass','已叮 · 可自摸，打出即過')
  if (g.dingOptions.length) return t('Press Ding first to see waits','先按「叮」預覽叫糊牌')
  return matchMedia('(pointer:coarse)').matches
    ? t('Your turn · Tap to discard','輪到你 · 輕觸一下出牌')
    : t('Your turn · Click to discard','輪到你 · 按一下出牌')
}

function toggleDing() {
  if (sending || !room?.game?.dingOptions.length) return
  resetHandInput()
  choosingDing = !choosingDing
  main.querySelector('#rack').innerHTML = controls()
  main.querySelector('[data-action=preview]').focus({preventScroll:true})
}

function dingHint() {
  return matchMedia('(pointer:coarse)').matches
    ? t('Slide to preview · Tap to declare','滑動預覽 · 輕觸出牌叮')
    : t('Hover to preview · Click to declare','移動滑鼠預覽 · 按一下出牌叮')
}

function previewTile(index) {
  const discard = index === undefined ? undefined : room.game.players[room.seat].hand[index]
  for (const el of main.querySelectorAll('.discards .matching')) el.classList.remove('matching')
  if (discard !== undefined) {
    for (const el of main.querySelectorAll(`.discards [data-tile="${discard}"]`)) el.classList.add('matching')
  }
  if (!choosingDing) return
  const preview = main.querySelector('#ding-preview')
  const waits = room.game.dingOptions.find(o => o.discard === discard)?.waits
  if (!waits) {
    preview.textContent = dingHint()
    return
  }
  preview.innerHTML = waitFaces(waits)
}

function waitFaces(waits) {
  const left = unseenTiles(room.game.players,room.seat,room.game.last)
  const total = waits.reduce((sum,v) => sum + left[v],0)
  const faces = waits.map(v => `<span class="wait${left[v] ? '' : ' exhausted'}" role="img" aria-label="${label(v,zh)} × ${left[v]}">
    ${tile(v,zh)}<b>×${left[v]}</b>
  </span>`).join('')
  return `<span>${t('Waits','叫糊')}</span><span class="waits">${faces}</span>
    <strong>${t(`${total} unseen`,`未見 ${total} 張`)}</strong>`
}

function waitIndicator(waits) {
  if (!waits?.length) return ''
  // The rack is replaced on each play. Restore the panel on the new
  // controls before the browser paints the updated counts.
  const previous = main.querySelector('[data-action=waits]')
  const focused = previous === document.activeElement
  const open = previous?.getAttribute('aria-expanded') === 'true'
  const pinned = previous?.hasAttribute('data-pinned')
  queueMicrotask(() => bindWaitIndicator(focused,open,pinned))
  return `<div class="wait-indicator">
    <button data-action="waits" aria-label="${t('Ding waits','叮後叫糊牌')}" aria-expanded="false" aria-controls="ding-waits" aria-describedby="ding-waits">!</button>
    <div id="ding-waits" role="tooltip" hidden>${waitFaces(waits)}</div>
  </div>`
}

function setWaitPanel(control, open) {
  control.setAttribute('aria-expanded',String(open))
  control.nextElementSibling.hidden = !open
}

function bindWaitIndicator(focused, open, pinned) {
  const control = main.querySelector('[data-action=waits]')
  if (!control) return
  const group = control.parentElement
  const show = visible => setWaitPanel(control,visible)
  if (pinned) control.setAttribute('data-pinned','')
  if (focused) control.focus({preventScroll:true})
  if (open) show(true)
  group.onpointerenter = e => {
    if (e.pointerType === 'mouse') show(true)
  }
  group.onpointerleave = e => {
    if (e.pointerType === 'mouse' && !control.hasAttribute('data-pinned') && !control.matches(':focus-visible')) show(false)
  }
  control.onfocus = () => { if (control.matches(':focus-visible')) show(true) }
  control.onblur = () => { if (!control.hasAttribute('data-pinned')) show(false) }
  control.onclick = () => show(control.toggleAttribute('data-pinned'))
}

function closeWaits() {
  const control = main.querySelector('[data-action=waits][aria-expanded=true]')
  if (!control) return
  control.removeAttribute('data-pinned')
  setWaitPanel(control,false)
}

function flowerPrompt() {
  const g = room.game
  const { type, from } = g.options[0]
  const risk = g.options.find(o => o.type === 'reveal')?.risk
  const flower = g.players[room.seat].hand.at(-1)
  const claim = type === 'oneRob' || type === 'sevenRob'
  const warning = !g.remaining && (risk !== undefined || claim)
    ? t('No replacement left. Stealing ends in a draw.','無牌可補，搶花即流局。')
    : risk !== undefined
    ? t(`Reveal and ${name(risk)} wins from you.`,`亮花即被 ${name(risk)} 七搶一。`)
    : claim
    ? t(`Steal from ${name(from)} and draw tile 17 to win.`,`搶 ${name(from)} 的花，補足十七張即食糊。`)
    : t('Six flowers in one hand. Hiding forfeits your win.','一家已有六花。藏花後今鋪不能食糊。')
  return `<div class="flower-prompt" role="status">${tile(flower,zh)}<span>${warning}</span></div>`
}

function handCards(own) {
  const g = room.game
  const locked = own.ding && own.hand.at(-1) < 34
  const allowed = canDiscard()
  const action = choosingDing ? t('Declare Ding with ','打出並叮 ') : t('Discard ','打出')
  return own.hand.map((v,i) => {
    if (g.exchange) {
      const selected = g.exchange.selected?.includes(i) ?? exchangeSlots.has(i)
      const disabled = rolling || !g.exchange.ready || g.exchange.selected || v >= 34
      return button('pick',tile(v,zh),'card',
        `aria-pressed="${selected}" aria-label="${label(v,zh)}" data-index="${i}" ${disabled ? 'disabled' : ''}`)
    }
    const last = i === own.hand.length-1
    const drawn = allowed && g.drawn && last
    const ready = g.dingOptions.some(o => o.discard === v)
    const enabled = allowed && !g.autoDiscard && v < 34 && (!locked || last) && (!choosingDing || ready)
    const chase = enabled && g.chase?.tile === v
    const tag = chase ? `<b class="chase-tag">追${drawn ? '×2' : ''}</b>` : ''
    const hint = chase ? t(' · Chase ',' · 追牌 ') + g.chase.amount * (drawn ? 2 : 1) : ''
    return button(choosingDing ? 'ding' : 'discard',tile(v,zh) + tag,`card${drawn ? ' drawn' : ''}${ready ? ' ready' : ''}`,
      `aria-label="${enabled ? action : ''}${label(v,zh)}${hint}" data-index="${i}" ${enabled ? '' : 'disabled'}`)
  }).join('')
}

function actionButtons() {
  if (room.game.result) return button('summary',t('Show summary','查看結算'),'gold')
  if (rolling) return `<span role="status">${rolling.reroll
    ? (rolling.lowBlue ? t('Blue ','藍骰 ')+rolling.lowBlue : rolling.reroll) + t(' · Reroll all dice',' · 重擲全部骰子')
    : t('Rolling for the exchange…','開局換牌 · 擲骰中…')}</span>`
  if (showExchange) return button('continue',t('Continue','繼續'),'gold')
  const exchange = room.game.exchange
  if (exchange?.deciding) {
    if (room.seat !== room.game.dealer) return `<span role="status">${t('Dealer is deciding on a second swap…','等待莊家決定是否再換一次…')}</span>`
    return button('repeat-exchange',t(`Swap ${exchange.count} again`,`再換 ${exchange.count} 張`),'outline') +
      button('finish-exchange',t('Draw and play','摸牌開局'),'gold')
  }
  if (exchange?.stacks) {
    if (room.game.turn !== room.seat) return `<span role="status">${t('Waiting for picks…','等待揀牌…')}</span>`
    const count = stackPicks.filter(Number.isInteger).length
    return `<span role="status">${t('Selected','已揀')} · ${count}/3</span>
      ${button('collect',t('Take tiles','收牌'),'gold',count === 3 ? '' : 'disabled')}`
  }
  if (exchange) {
    if (exchange.selected) return `<span role="status">${t('Locked in · Waiting for others…','已確認 · 等待其他玩家…')}</span>`
    return `<span role="status">${t('Select tiles','選擇換牌')} · ${exchangeSlots.size}/${exchange.count}</span>
      ${button('exchange',t('Confirm','確認換牌'),'gold',exchangeSlots.size === exchange.count ? '' : 'disabled')}`
  }
  if (choosingDing) return `
    <div class="wait-space"><div id="ding-preview" role="status" aria-atomic="true">${dingHint()}</div></div>
    ${button('preview',t('Cancel 叮','取消叮'),'outline')}`
  const g = room.game
  const actions = {
    reveal: t('Reveal','亮花'), hide: t('Hide · 相公','藏花 · 相公'),
    sevenRob: t('Steal · 七搶一','七搶一'), oneRob: t('Steal · 一搶七','一搶七'),
    win: g.last?.rob ? t('Rob kong','搶槓') : t('Win','食糊'), chow: t('Chow','上'), pung: t('Pung','碰'), kong: t('Kong','槓'),
    concealed: t('Kong','暗槓'), add: t('Add kong','加槓'), pass: t('Pass','過'),
  }
  const choices = g.options.map(({type,use,tile: v},i) => {
    const preview = type === 'chow' ? tiles(use) : v !== undefined ? tile(v,zh) : ''
    return button('choose',actions[type] + preview,type === 'pass' || type === 'hide' || (type === 'reveal' && i > 0) ? 'outline' : 'gold',`data-index="${i}"`)
  }).join('')
  const chase = g.chase?.count >= 2 && !g.claiming && !g.decidingFlower
    ? `<span class="chase-now">${tile(g.chase.tile,zh)} 追 ${g.chase.count}/4 <b>${g.chase.amount} ${t('pts','分')}</b></span>` : ''
  const hint = g.claiming ? t('Waiting for claims…','等待其他玩家…') :
    canDiscard() ? turnHint() : t(`${name(g.turn)} is choosing…`,`${name(g.turn)} 選牌中…`)
  return `${g.decidingFlower ? flowerPrompt() : g.claiming && choices ? tile(g.last.tile,zh) : `<span role="status">${chase}${hint}</span>`}
    ${g.dingOptions.length ? button('preview',t('Ding · 叮','叮'),'gold') : ''}
    ${choices}`
}

function controls() {
  const own = room.game.players[room.seat]
  const mode = choosingDing ? ' declaring' : ''
  return `<div class="status${mode}">
      ${playerLabel(own,room.seat)}
      <div class="actions">${actionButtons()}</div>
      <div class="rack-side">
        <div class="own-flowers">${tiles(own.flowers)}</div>
        ${waitIndicator(room.game.dingWaits)}
      </div>
    </div>
    <div class="rack-tiles">
      <div class="hand${mode}">${handCards(own)}</div>
      ${own.melds.length ? `<div class="sets">${melds(own)}</div>` : ''}
    </div>`
}

function scoreTable(final) {
  const {totals,ledger,shares} = final ?? room.score
  const signed = amount => amount > 0 ? '+' + amount : amount
  const middle = ledger?.settled ?? shares
  return `<table>
    <thead><tr><th>${t('Player','玩家')}</th>
      ${middle ? `<th>${ledger ? t('Settled','已結') : t('Jackpot','彩池')}</th>` : ''}
      <th>${ledger ? t('If settled now','現時埋單') : t('Final total','總分')}</th></tr></thead>
    <tbody>${totals.map((total,i) => `<tr>
      <td>${name(i,final)}${final?.seat === i ? t(' (you)','（你）') : ''}</td>
      ${middle ? `<td>${signed(middle[i])}</td>` : ''}
      <td><b>${signed(total)}</b></td></tr>`).join('')}</tbody>
  </table>`
}

function scoreboard(showReceipt = false) {
  const { ledger, payments } = room.score
  const pot = t('Jackpot','彩池')
  const account = seat => seat === null ? pot : name(seat)
  const lines = entries => entries.map(({from,to,count,amount,reason,tile}) => `<li>
    <span>${account(from)} → ${account(to)}</span>
    <small>${reason ? paymentReason(reason,t) : count + t(count === 1 ? ' pull' : ' pulls',' 口')}${tile === undefined ? '' : ' · ' + label(tile,zh)}</small><b>${amount}</b>
  </li>`).join('')
  return `<div class="scores">
    <div class="pot-balance"><b>${pot} · ${ledger.jackpot ?? 0} ${t('pts','分')}</b><small>${t('Next self-draw wins','下次自摸獨收')}</small></div>
    ${room.game.exchanged ? `<details class="exchange-history" ${showReceipt ? 'open' : ''}>
      <summary>${t('Your opening exchange','你的開局換牌')}</summary>
      ${exchangePanel(room.game.exchanged,room.seat,name,t,tiles,true)}
    </details>` : ''}
    <h3>${t('Open pulls · 拉數','拉數')}</h3>
    <ul>${lines(ledger.pulls) || `<li>${t('No open pulls','沒有未結拉數')}</li>`}</ul>
    ${payments.length ? `<h3>${t('Settled this hand','今鋪已結')}</h3><ul>${lines(payments)}</ul>` : ''}
    ${scoreTable()}
  </div>`
}

function endTally() {
  const pot = room.score.ledger.jackpot
  modal(t('End tally now?','確定埋單？'),`<div class="end-tally">
    <p>${t('Settle all pulls in full, close this room and show everyone their final scores.','全數結清拉數，關閉房間並向所有玩家顯示最終分數。')}</p>
    ${pot ? `<h3>${t('Jackpot','彩池')} · ${pot} ${t('pts','分')}</h3>
      <p>${t('Tied lowest scores share the award. Spare points go to lower scores first, then in dealer order.','最低分並列時平分。餘分先給分數較低者，同分由莊家起依次分配。')}</p>
      ${button('confirm-settle',t('Split among all four','四家平分彩池'),'primary','data-split="all"')}
      ${button('confirm-settle',t('Give to lowest score','彩池歸最低分者'),'secondary','data-split="lowest"')}`
      : button('confirm-settle',t('Close room','關閉房間'),'primary')}
    ${button('close',t('Cancel','取消'),'plain')}
  </div>`)
}

function finalScores(final) {
  modal(t('Final scores','最終分數'),`<div class="scores final-scores">
    ${scoreTable(final)}
    ${button('close',t('Done','完成'),'primary wide')}
  </div>`)
}

function reportControls(seat) {
  const newIssue = 'https://github.com/martin0wong/hk-taiwan-mahjong/issues/new'
  const draft = reports[seat]?.draft
  const action = button('report',draft ? t('Edit draft','修改草稿') : t('Report incorrect','報告計番錯誤'),
    'plain small',`data-index="${seat}"`)
  const notice = t('Only report scoring bugs. To skip a fan, the host can use Review awards.',
    '只報告自動計番錯誤。自訂家規或不計某番，請由房主核對牌型。')
  const privacy = t('Submit the draft yourself on GitHub. Your GitHub username, the winning hand, table history and both fan lists will be public.',
    '請用自己的 GitHub 帳戶提交草稿。提交後會公開你的 GitHub 用戶名、食糊牌、出牌紀錄及更正前後的番種。')
  return `<div class="report-note">
    ${action}<small><span>${notice} </span>${privacy}</small>
    ${draft ? `<div role="status">
      <a href="${newIssue}?${escape(new URLSearchParams(draft).toString())}" target="_blank" rel="noreferrer">${t('Review draft on GitHub ↗','在 GitHub 查看草稿 ↗')}</a>
    </div>` : ''}
  </div>`
}

function handPoints(seat) {
  const { base, lines, fan, extra, value, dealerValue, reviewed } = room.score.byWinner[seat]
  const amount = dealerValue
    ? t(`Dealer ${dealerValue} · Others ${value} each`,`莊家 ${dealerValue} · 其餘每家 ${value}`)
    : t('Points per payer','每家分數') + ' · ' + value
  const bases = dealerValue
    ? t(`Base ${base} (dealer ${dealerValue-fan-extra})`,`底 ${base}（莊家 ${dealerValue-fan-extra}）`)
    : t('Base ','底 ') + base
  const editable = room.host === room.seat && !room.score.closed
  return `<div class="points-heading">
      <div><b>${amount}</b>
        <div>${bases} + ${fan} ${t('fan','番')}${extra ? ' + '+extra+t(' extra',' 其他番') : ''}</div></div>
      ${editable ? button('review',t('Review awards','核對牌型'),'secondary small',`data-index="${seat}"`) : ''}
    </div>
  <div class="report-controls">${reportControls(seat)}</div>
  <div class="points">
    <details class="awards" open><summary>${reviewed ? t('Reviewed by host','房主核對') : t('Automatic scoring','自動計番')}</summary>
      ${lines.map(line => {
        const e = fanByKey[line.key]
        return `<div><span>${e.zh}${t(' · '+e.en,'')}</span>
          <b>${line.count > 1 ? line.count+' × '+line.value+' = ' : ''}${line.total}</b></div>`
      }).join('')}
    </details>
    ${editable ? `<form class="fan" data-seat="${seat}">
      <label>${t('Other fan','其他番')}<input name="extra" type="number" inputmode="numeric" min="0" max="9999" value="${extra}" required></label>
      <button class="secondary small" type="submit">${t('Apply','更新')}</button>
    </form>` : ''}
  </div>
  <div class="edit-slot"></div>`
}

function winningHands() {
  const g = room.game
  const { type, winner, winners, from, flower, reason, rob } = g.result
  if (type === 'draw') return `<h2>${t('Draw','流局')}</h2>${reason === 'noReplacement'
    ? `<p>${t('No replacement left after the flower steal.','搶花後無牌可補，未足十七張。')}</p>` : ''}`
  const title = winners
    ? (winners.length === 2 ? t('Two winners · 一炮雙響','一炮雙響') : t('Three winners · 一炮三響','一炮三響'))
    : name(winner) + t(' wins!',' 食糊！')
  const source = flower ? fanByKey[flower].zh + t(' · Paid by ',' · 付款：') + name(from)
    : winner === from ? t('Self-drawn','自摸')
    : (rob ? t('Robbed kong from ','搶槓：') : t('Discarded by ','出銃：')) + name(from)
  const winningTile = g.players[winner].hand.at(-1)
  return `<h2>${title}</h2><p>${source}${flower ? '' : ' · ' + label(winningTile,zh)}</p>
    ${(winners ?? [winner]).map(seat => {
      const player = g.players[seat]
      const points = room.score.byWinner[seat]
      return `<article data-winner="${seat}">
        ${winners ? `<h3><b class="wind">${wind(seat)}</b> ${name(seat)} <strong>+${points.value}</strong></h3>` : ''}
        <div class="reveal">${player.melds.map(m => `<div>${tiles(m.tiles)}</div>`).join('')}${tiles(player.hand.slice(0,-1))}${tile(player.hand.at(-1),zh,'winning-tile')}
          ${player.flowers.length ? `<div class="win-flowers">${tiles(player.flowers)}</div>` : ''}</div>
        ${handPoints(seat)}
      </article>`
    }).join('')}`
}

function discardLog(history) {
  const claims = {win:t('Win','食糊'),chow:t('Chow','上'),pung:t('Pung','碰'),kong:t('Kong','槓')}
  return `<div class="discard-log" hidden>
    <div class="seat-key">${room.names.map((_,i) => `<span><b>${wind(i)}</b> ${name(i)}</span>`).join('')}</div>
    <ol>${history.map(({seat,tile:v,ding,claim},i) =>
      `<li class="${claim ? 'claimed' : ''}"><span>${i+1} <b>${wind(seat)}</b></span>${tile(v,zh)}
        <strong>${[ding && '叮',claims[claim]].filter(Boolean).join(' · ')}</strong></li>`).join('')}</ol>
  </div>`
}

function result() {
  const bots = room.bots?.flatMap((level,i) => level ? [i] : []) ?? []
  const history = room.game.discardHistory
  return `<div class="summary-layer" data-number="${room.game.number}">
    <section class="panel outcome" aria-label="${t('Hand summary','本鋪結算')}">
      <div class="summary-bar">
        ${button('breakdown',t('Summary','結算'),'plain','aria-pressed="true"')}
        ${history?.length ? button('history',t('Discards','出牌紀錄')+' · '+history.length,'plain','aria-pressed="false"') : ''}
        ${button('table',t('View table','查看牌枱'),'secondary small')}
      </div>
      <div class="summary-body">
        ${winningHands()}
        ${scoreboard()}
        ${bots.length ? `<details class="bot-settings"><summary>${t('Bot difficulty','電腦難度')}</summary>
          ${bots.map(i => `<div class="seat"><b class="wind">${wind(i)}</b>${name(i)}${botLevel(i)}</div>`).join('')}
        </details>` : ''}
        ${settingsButton()}
      </div>
      ${history?.length ? discardLog(history) : ''}
      <div class="next-hand">${room.seat === room.host ? `
        ${button('settle',t('End tally now','埋單結清'),'secondary')}
        ${button('start',t('Next hand','下一鋪'),'primary')}` : `<p>${t('Waiting for the host…','等待房主…')}</p>`}
      </div>
    </section>
  </div>`
}

function table() {
  const g = room.game
  const exchange = g.exchange?.deciding || showExchange ? g.exchanged :
    g.exchange?.round === 2 ? {...g.exchange,previous:g.exchanged.received} : g.exchange
  const panel = rolling ? rolling.html : exchange?.stacks
    ? stackPanel(exchange,g.turn,room.seat,stackPicks,name,t,tiles)
    : exchange ? exchangePanel(exchange,room.seat,name,t,tiles) : ''
  const rows = Math.max(3,...g.players.map(p => Math.ceil(p.discards.length/6)))
  return `<section class="table" ${g.result ? 'inert' : ''}>
    <div class="felt" style="--rows:${rows}">
      <div class="surface">
        ${exchange ? '' : compass(g)}
        ${g.players.map(seatView).join('')}
      </div>
      ${g.players.map((player,i) => i === room.seat ? '' : playerLabel(player,i)).join('')}
      ${panel}
    </div>
    <div id="rack">${controls()}</div>
  </section>${g.result ? result() : ''}`
}

function showTable(visible) {
  const layer = main.querySelector('.summary-layer')
  layer.hidden = visible
  main.querySelector('.table').inert = !visible
  main.querySelector(visible ? '[data-action=summary]' : '.summary-bar [aria-pressed=true]').focus({preventScroll:true})
}

function showHistory(visible) {
  const log = main.querySelector('.discard-log')
  if (!log) return
  log.hidden = !visible
  main.querySelector('.summary-body').hidden = visible
  main.querySelector('[data-action=breakdown]').setAttribute('aria-pressed',String(!visible))
  main.querySelector('[data-action=history]').setAttribute('aria-pressed',String(visible))
}

function editHand(winner, report, previous) {
  const body = main.querySelector('.summary-body')
  const article = body.querySelector(`[data-winner="${winner}"]`)
  const container = article.querySelector('.edit-slot')
  const action = report ? 'report' : 'review'
  const trigger = article.querySelector(`[data-action=${action}]`)
  if (!trigger || trigger.disabled) return
  const top = body.scrollTop
  article.dataset.edit = action
  const tab = main.querySelector('[data-action=breakdown]')
  tab.textContent = trigger.textContent
  function cancel() {
    if (sending) return
    container.replaceChildren()
    delete article.dataset.edit
    tab.textContent = t('Summary','結算')
    body.scrollTop = top
    trigger.focus({preventScroll:true})
  }
  const form = openHandEditor({container,room,t,winner,report,save:request,cancel})
  const draft = report && reports[winner]?.awards
  if (previous || draft) {
    for (const input of form.querySelectorAll('[data-key]')) {
      const value = previous ? previous.querySelector('#'+input.id).value : String(draft[input.dataset.key] ?? 0)
      if (input.value === value) continue
      input.value = value
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
  }
  if (previous) {
    if (form.elements.apply) form.elements.apply.checked = !!previous.elements.apply?.checked
    const search = form.querySelector('[type=search]')
    search.value = previous.querySelector('[type=search]').value
    search.oninput()
    form.querySelector('.fan-list').scrollTop = previous.querySelector('.fan-list').scrollTop
  }
  body.scrollTop = Math.max(0,container.offsetTop + container.offsetHeight - body.clientHeight)
  if (!previous) {
    form.tabIndex = -1
    form.focus({preventScroll:true})
  }
}

function render(keepEditor = true) {
  resetHandInput()
  clearTimeout(rollTimer)
  const exchange = room?.game?.exchange
  const rollTarget = !room?.game && room?.seatRoll ? room.seatRoll
    : exchange?.ready && exchange.round !== 2 && !exchange.selected ? exchange : null
  rolling = rollStartedAt !== undefined && rollTarget &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    diceRoll(rollTarget,performance.now()-rollStartedAt)
  if (rolling) rollTimer = setTimeout(render,Math.ceil(rolling.remaining))
  else rollStartedAt = undefined
  document.body.classList.toggle('playing', !!room?.game)
  const playing = !!room?.game
  if (document.body.classList.contains('at-table') !== playing) {
    document.body.classList.toggle('at-table',playing)
    nav()
  }
  const old = main.querySelector('.summary-layer')
  const sameHand = old && room?.game?.result && Number(old.dataset.number) === room.game.number
  const history = sameHand && old.querySelector('.discard-log:not([hidden])')
  const editor = sameHand && keepEditor && old.querySelector('.hand-editor')
  const top = sameHand && (history || old.querySelector('.summary-body')).scrollTop
  if (!sameHand) reports = {}
  main.innerHTML = !room ? home() : room.game ? table() : lobby()
  if (sameHand) {
    if (editor) editHand(Number(editor.dataset.seat),editor.closest('article').dataset.edit === 'report',editor)
    if (history) showHistory(true)
    if (old.hidden) showTable(true)
    if (keepEditor) main.querySelector(history ? '.discard-log' : '.summary-body').scrollTop = top
  }
}

function errorText(error) {
  return ({
    storage_unconfigured: t('Room storage is not set up yet. Please contact the site owner.','房間儲存服務尚未設定，請聯絡網站管理員。'),
    expired: t('Your seat is no longer active.','座位已失效。'),
    missing: t('Room not found. Check the code.','找不到房間，請檢查編號。'),
    full: t('This room is full.','房間已滿。'),
    name: t('Enter a valid nickname.','請輸入有效的暱稱。'),
    duplicate: t('That nickname is taken.','此暱稱已被使用。'),
    unchanged: t('Change at least one automatic fan count.','請更正至少一項自動計番次數。'),
    stale: t('The table changed. Please try again.','牌局已更新，請再試。'),
  })[error] || t('Connection problem. Please try again.','連線出現問題，請再試。')
}

function reset() {
  transfers.clear()
  if (session) sessionStorage.removeItem('seat:' + session.code)
  clearTimeout(rollTimer)
  rollStartedAt = rolling = undefined
  history.replaceState(null, '', '/')
  room = session = undefined
  choosingDing = false
  exchangeSlots.clear()
  stackPicks = []
  showExchange = false
  offline = false
  dialog.close()
  render()
}

function syncLater(delay) {
  clearTimeout(timer)
  if (session) timer = setTimeout(() => request('read'), delay)
}

function resumeRoom() {
  if (document.hidden || !session) return
  // A move may already be committed. Let it finish and read once afterwards.
  if (sending) {
    syncAfterSend = true
    return
  }
  // A suspended poll can block every new read. Retire it immediately, then
  // coalesce the visibility, focus and restore events into one fresh poll.
  pendingRead?.abort()
  pendingRead = undefined
  syncLater(50)
}

async function request(action, extra = {}) {
  const polling = action === 'read'
  if (sending || (polling && (!session || pendingRead))) return
  // A background read must never swallow a click or overwrite a newer move.
  clearTimeout(timer)
  const controller = new AbortController()
  if (polling) pendingRead = controller
  else {
    pendingRead?.abort()
    pendingRead = undefined
    sending = true
  }
  const form = dialog.open ? dialog : main.querySelector('.hand-editor')
  const submit = !polling && form?.querySelector('[type=submit]')
  if (submit) submit.disabled = true
  const g = room?.game
  let delay
  try {
    const response = await fetch('/api/room', {
      method: 'POST', headers: { 'Content-Type':'application/json' },
      body: JSON.stringify({ action, ...session, version:room?.version, move:g?.move, number:g?.number, ...extra }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
    const data = await response.json()
    if (controller.signal.aborted) return
    if (data.left) {
      reset()
      if (data.final) finalScores(data.final)
      return
    }
    if (data.error === 'missing' || data.error === 'expired') {
      if (session) reset()
    }
    if (data.error === 'busy') throw new Error()
    if (data.error) {
      const output = form?.querySelector('.error')
      if (output) output.textContent = errorText(data.error)
      else notify(errorText(data.error))
      return
    }
    if (!response.ok || !data.code) throw new Error()
    delay = data.pollAfter
    if (offline) notify(t('Reconnected','已重新連線'))
    offline = false
    if (data.token) {
      session = { code:data.code, token:data.token }
      sessionStorage.setItem('seat:' + data.code, data.token)
      sessionStorage.nickname = extra.name
      history.replaceState(null,'','/?room=' + data.code)
      dialog.close()
    }
    if (room?.version === data.version && !data.report) return
    if (dialog.querySelector('.end-tally')) dialog.close()
    if (data.report?.draft) {
      reports[extra.winner] = {draft:data.report.draft,awards:extra.awards}
      delete data.report
    }
    // Allow an existing table on the previous server version to finish its game.
    if (data.game) data.game.dingOptions ??= []
    if (action === 'settings' || action === 'review') {
      dialog.close()
      notify(action === 'review' ? t('Hand updated','今鋪已更新') : t('Saved for the next deal','已儲存，下一鋪生效'))
    } else if (dialog.querySelector('#editor') &&
        (data.game?.number !== room?.game?.number || data.game?.settled !== room?.game?.settled ||
         JSON.stringify(data.settings) !== JSON.stringify(room?.settings))) dialog.close()
    if (dialog.querySelector('.scores') && (!data.game || data.game.result)) dialog.close()
    if (!data.game?.dingOptions.length || data.game.number !== g?.number || data.game.move !== g?.move) choosingDing = false
    const exchange = data.game?.exchange
    if (!exchange?.ready || exchange.selected || data.game.number !== g?.number || data.game.move !== g?.move) exchangeSlots.clear()
    if (data.game?.number !== g?.number || data.game?.move !== g?.move) {
      stackPicks = exchange?.stacks?.map(stack => stack.count === 1 ? 0 : null) ?? []
    }
    if (data.game && data.game.number !== g?.number) {
      clearTimeout(toastTimer)
      toast.textContent = ''
    }
    // A first read restores an existing seat. Only animate a new roll.
    if (room && !data.game && !room.seatRoll && data.seatRoll) rollStartedAt = performance.now()
    if (room && exchange?.ready && (!g?.exchange || data.game.number !== g.number)) rollStartedAt = performance.now()
    if (room && !data.seatRoll && !exchange?.ready) rollStartedAt = undefined
    if (!data.game?.exchanged || exchange || data.game.result || g?.exchange?.deciding) showExchange = false
    else if (g?.exchange || (data.game.number !== g?.number && data.game.exchanged.opening)) showExchange = true
    const previous = room
    const potChanged = room?.score?.ledger.jackpot !== data.score?.ledger.jackpot
    room = data
    if (potChanged || data.game?.number !== g?.number) nav()
    render(polling)
    transfers.update(previous,room)
    const scores = dialog.open && dialog.querySelector('.scores')
    if (scores && (potChanged || previous.score.payments.length !== data.score.payments.length ||
        (g?.exchange && data.game.exchanged))) {
      scores.outerHTML = scoreboard(scores.querySelector('.exchange-history')?.open)
    }
    if (action === 'bot' && room.game?.result) main.querySelector('.bot-settings').open = true
    if (['review','score','report'].includes(action)) {
      const article = main.querySelector(`[data-winner="${extra.winner}"]`)
      const target = action === 'report' ? article?.querySelector('.report-controls') : article
      target?.scrollIntoView({block:action === 'report' ? 'center' : 'start'})
    }
    if (sound) playCues(tableCues(g, room.game, room.seat))
  } catch {
    if (controller.signal.aborted) return
    if (polling) {
      if (!offline) notify(t('Connection lost. Reconnecting…','連線中斷，正在重新連線…'))
      offline = true
    } else {
      const output = form?.querySelector('.error')
      if (output) output.textContent = errorText()
      else notify(errorText())
    }
  } finally {
    if (!controller.signal.aborted) {
      pendingRead = undefined
      sending = false
      if (submit) submit.disabled = false
      const nextPoll = offline ? 4000 : room?.game && !room.game.result ? Math.max(100,delay ?? 1250) : 2000
      syncLater(syncAfterSend ? 0 : nextPoll)
      syncAfterSend = false
    }
  }
}

main.addEventListener('change', e => {
  if (e.target.name === 'exchangeMode') {
    const exchangeMode = e.target.value
    e.target.value = room.settings.exchangeMode ?? 'off'
    request('settings',{...room.settings,exchangeMode})
    return
  }
  if (!e.target.matches('.bot-level')) return
  const target = Number(e.target.dataset.index)
  const level = e.target.value
  e.target.value = room.bots?.[target] ?? ''
  request('bot', {target,level})
})

main.addEventListener('input', e => {
  if (e.target.name !== 'extra') return
  const changed = e.target.valueAsNumber !== room.score.byWinner[e.target.form.dataset.seat].extra
  for (const form of main.querySelectorAll('.fan')) {
    if (form === e.target.form) continue
    for (const field of form.elements) field.disabled = changed
  }
  for (const btn of main.querySelectorAll('.next-hand button, [data-action=review], [data-action=report], [data-action=settings], .bot-level')) btn.disabled = changed
})

main.addEventListener('submit', e => {
  e.preventDefault()
  if (e.target.matches('.fan')) request('score', { winner:Number(e.target.dataset.seat), extraFan:Number(e.target.elements.extra.value) })
})

dialog.addEventListener('submit', e => {
  e.preventDefault()
  if (e.target.id === 'editor') return
  const fields = Object.fromEntries(new FormData(e.target))
  const join = 'code' in fields
  if (join) fields.code = fields.code.trim().toUpperCase()
  request(join ? 'join' : 'create', fields)
})

async function copy(link) {
  const value = link ? location.origin + '/?room=' + room.code : room.code
  try {
    await navigator.clipboard.writeText(value)
    notify(link ? t('Invite link copied','已複製連結') : t('Room code copied','已複製編號'))
  } catch {
    modal(t('Copy invite','複製邀請'), `<input readonly value="${value}">`)
    dialog.querySelector('input').select()
  }
}

const resetHandInput = bindHandInput(main, index => {
  if (sending || rolling || dialog.open || !room?.game) return
  const exchange = room.game.exchange
  if (exchange?.ready && !exchange.selected) {
    if (exchangeSlots.has(index)) exchangeSlots.delete(index)
    else if (exchangeSlots.size < exchange.count) exchangeSlots.add(index)
    else return
    main.querySelector(`.card[data-index="${index}"]`).setAttribute('aria-pressed',String(exchangeSlots.has(index)))
    main.querySelector('.actions').innerHTML = actionButtons()
    return
  }
  if (!canDiscard() || room.game.autoDiscard) return
  if (sound) unlockSound()
  request(choosingDing ? 'ding' : 'discard', {index})
}, previewTile)

document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.wait-indicator')) closeWaits()
})

// A held key must not repeat a discard.
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeWaits()
  if (e.repeat && e.key === 'Enter' && e.target.matches('.card')) e.preventDefault()
  if (e.key === 'Escape' && choosingDing && !dialog.open) toggleDing()
})

document.addEventListener('click', e => {
  const target = e.target.closest('button[data-action]')
  if (target?.matches('.card')) return
  if (sound && target?.dataset.action !== 'sound') unlockSound()
  if (!target) return
  const index = Number(target.dataset.index)
  const action = target.dataset.action
  switch (action) {
    case 'stack': {
      if (sending || room.game.turn !== room.seat) break
      const stack = Number(target.dataset.stack)
      stackPicks[stack] = index
      for (const pick of target.parentElement.children) pick.setAttribute('aria-pressed',String(pick === target))
      main.querySelector('.actions').innerHTML = actionButtons()
      break
    }
    case 'collect':
      request('collect',{indices:stackPicks})
      break
    case 'repeat-exchange': case 'finish-exchange':
      request('exchangeDecision',{again:action === 'repeat-exchange'})
      break
    case 'exchange':
      if (room?.game?.exchange?.count === exchangeSlots.size) request('exchange',{indices:[...exchangeSlots]})
      break
    case 'continue':
      showExchange = false
      render()
      break
    case 'sound':
      sound = !sound
      localStorage.sound = sound ? 'on' : 'off'
      nav()
      if (sound) {
        unlockSound()
        playCues(['turn'])
      } else muteSound()
      break
    case 'language':
      zh = !zh
      localStorage.language = zh ? 'zh' : 'en'
      nav()
      render()
      break
    case 'rules': rules(); break
    case 'table': showTable(true); break
    case 'summary': showTable(false); break
    case 'history': showHistory(true); break
    case 'breakdown': showHistory(false); break
    case 'review': case 'report':
      if (!sending) editHand(index,action === 'report')
      break
    case 'settings':
      dialog.close()
      openEditor({dialog,modal,room,t,save:request})
      break
    case 'ledger': modal(t('Table points','枱面分數'),scoreboard()); break
    case 'settle': endTally(); break
    case 'confirm-settle':
      dialog.close()
      request('settle',{split:target.dataset.split})
      break
    case 'preview': toggleDing(); break
    case 'close': dialog.close(); break
    case 'create': case 'join': entryForm(action === 'join'); break
    case 'code': case 'link': copy(action === 'link'); break
    case 'remove': case 'leave': {
      const question = action === 'leave' ? leaveText() + '?' : t('Remove ','移除 ') + (room.bots?.[index] ? name(index) : room.names[index]) + '?'
      const warning = room.game ? t('This ends play and clears the group’s points.','此操作會結束牌局並清除全枱分數。') : ''
      if (confirm(question + ' ' + warning)) request(action, { target:index })
      break
    }
    case 'roll':
      request('roll')
      break
    case 'start': case 'choose':
      if (action === 'choose' && room.game.options[index]?.type === 'hide' &&
          !confirm(t('Keep this flower hidden? You can only draw and discard for the rest of the hand. You cannot win and can still lose points.','確定藏花相公？今鋪只能摸打，不能食糊或上碰槓，仍要付分。'))) break
      request(action, { index })
      break
  }
})

nav()
render()
if (invite) {
  const token = sessionStorage.getItem('seat:' + invite)
  if (token) {
    session = { token, code:invite }
    request('read')
  } else entryForm(true,invite)
}
document.addEventListener('visibilitychange', resumeRoom)
document.addEventListener('resume', resumeRoom)
window.addEventListener('focus', resumeRoom)
window.addEventListener('online', resumeRoom)
window.addEventListener('pageshow', e => {
  if (e.persisted) resumeRoom()
})
