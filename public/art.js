const paths = {
  ledger:'M4 4h16v16H4zM4 10h16M10 10v10M14 14h2m-2 3h2',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
  sound:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
  muted:'M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6',
  plus:'M12 4v16M4 12h16',
  join:'M11 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-8M3 12h12m-5-5 5 5-5 5',
  people:'M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7Zm7 0a3.5 3.5 0 0 1 0 7m2 3q4 1 4 6',
  lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2Zm1 0V8a5 5 0 0 1 10 0v2m-5 4v3',
  tile:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM12 7v10M9 10h6v4H9Z',
  close:'m6 6 12 12M6 18 18 6',
  copy:'M9 9h12v12H9ZM15 5V3H3v12h2',
  link:'M10 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2m2 5a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
  leave:'M13 4H3v16h10M9 12h13m-5-5 5 5-5 5',
}
export const icon = key => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`

const glyphs = '東南西北中發白春夏秋冬梅蘭菊竹'
const honors = ['East','South','West','North','Red dragon','Green dragon','White dragon',
  'Spring','Summer','Autumn','Winter','Plum','Orchid','Chrysanthemum','Bamboo flower']
const digits = '一二三四五六七八九'
const green = '#0b5a3c', red = '#ae1730', blue = '#143981'

// Face layouts referenced from https://commons.wikimedia.org/wiki/File:Mahjong_Tiles.jpg
function dots(rank) {
  function pip(x, y, color, r = 9) {
    return `<g transform="translate(${x} ${y}) scale(${r / 10})" fill="${color}">
      <circle r="10"/><circle r="6.55" fill="none" stroke="#fff6df" stroke-width="1.65"/>
      <circle r="2.9" fill="none" stroke="#fff6df" stroke-width="1.35"/>
    </g>`
  }
  const pair = (y, color, radius) => pip(13,y,color,radius) + pip(35,y,color,radius)
  const three = (y, color) => [8.5,24,39.5].map(x => pip(x,y,color,7.2)).join('')
  const corners = () => pip(12,14,green) + pip(36,14,blue) + pip(12,50,blue) + pip(36,50,green)
  switch (rank) {
    case 1:
      return `<g transform="translate(24 32)" fill="none">
        <circle r="19.8" stroke="${blue}" stroke-width="4.8"/>
        <circle r="14.8" stroke="${green}" stroke-width="4"/>
        <circle r="10.5" stroke="${red}" stroke-width="3.6"/>
      </g>`
    case 2: return pip(24,17,green,13.5) + pip(24,47,blue,13.5)
    case 3: return pip(11,12,green) + pip(24,32,red) + pip(37,52,blue)
    case 4: return corners()
    case 5: return corners() + pip(24,32,red)
    case 6: return pair(11,green) + pair(34,red) + pair(54,red)
    case 7:
      return pip(8.5,9,green,7.2) + pip(24,15,green,7.2) + pip(39.5,21,green,7.2)
        + pair(37,red,7.6) + pair(54,red,7.6)
    case 8: return [9,24.33,39.67,55].map(y => pair(y,blue,7.2)).join('')
    case 9: return three(13,green) + three(32,red) + three(51,blue)
  }
}

function bamboo(rank) {
  function stalk(x, y, color = green, angle = 0, size = 1) {
    return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})">
      <path fill="${color}" d="M0-13Q6-13 3.2-5Q5 0 3.2 5Q6 13 0 13T-3.2 5Q-5 0-3.2-5Q-6-13 0-13Z"/>
      <path d="M-1-10v4m0 3v6m0 3v4" stroke="#fff9d8" stroke-opacity=".76" stroke-width="1.35" stroke-linecap="round"/>
    </g>`
  }
  const corners = () => [12,36].map(x => stalk(x,17) + stalk(x,47)).join('')
  const row = (y, middle, size = 1) => stalk(9,y,green,0,size) + stalk(24,y,middle,0,size) + stalk(39,y,green,0,size)
  switch (rank) {
    case 2: return stalk(24,17) + stalk(24,47)
    case 3: return stalk(24,17) + stalk(12,47) + stalk(36,47)
    case 4: return corners()
    case 5: return corners() + stalk(24,32,red)
    case 6: return row(17,green) + row(47,green)
    case 7: return stalk(24,12,red,0,.72) + row(32,blue,.72) + row(52,blue,.72)
    case 8: {
      const half = stalk(7,17) + stalk(15.5,19,green,41,.84)
        + stalk(32.5,19,green,-41,.84) + stalk(41,17)
      return half + `<g transform="translate(0 64) scale(1 -1)">${half}</g>`
    }
    case 9: return [12,32,52].map(y => row(y,red,.72)).join('')
  }
}

function bonus(t) {
  const index = t - 34
  const ink = index < 4 ? red : blue
  const number = index % 4 + 1
  function bloom(x, y, size, petals = 5, color = red) {
    const petal = i => `<ellipse cy="-6" rx="${petals > 6 ? 1.9 : 4}" ry="5.8" transform="rotate(${360*i/petals})" fill="${color}"/>`
    return `<g transform="translate(${x} ${y}) scale(${size})">
      ${Array.from({length:petals}, (_,i) => petal(i)).join('')}
      <circle r="3.3" fill="#edb947"/>
    </g>`
  }
  const stem = path => `<path d="${path}" stroke="${green}" stroke-width="2.4" fill="none"/>`
  const leaves = path => `<path d="${path}" fill="${green}"/>`
  function picture() {
    switch (index) {
      case 0: // Spring
        return stem('M5 60Q17 54 26 24M14 51L12 33M19 42L35 36')
          + leaves('M11 54Q6 40 2 43Q1 52 11 54M18 46Q33 41 37 50Q29 54 18 46')
          + bloom(23,24,.67) + bloom(11,34,.62) + bloom(35,35,.66)
      case 1: // Summer lotus
        return stem('M23 61Q19 49 24 35')
          + leaves('M2 47Q14 39 27 50L36 43Q49 45 41 53Q20 62 2 47')
          + `<path fill="${red}" d="M24 39Q9 39 4 24Q15 24 18 30Q18 22 24 16Q30 22 30 30Q34 24 44 24Q39 39 24 39"/>`
      case 2: // Autumn maple
        return stem('M10 60L26 36') + `<path fill="${red}" d="M16 50L3 42L10 40L5 30L18 36L18 24L23 27L31 18L31 33L43 31L38 40L45 44L28 46L30 56Z"/>`
      case 3: // Winter pine
        return stem('M14 61L23 25M18 48L6 40M20 42L39 34')
          + leaves('M7 32Q16 9 31 24L36 29ZM17 43Q32 23 46 38ZM2 47Q3 33 20 45ZM14 54Q27 40 41 50Z')
      case 4: // Plum
        return stem('M4 60Q22 52 24 28M16 49L34 42')
          + leaves('M14 51Q2 48 3 36Q15 41 14 51') + bloom(23,28,1) + bloom(35,42,.72)
      case 5: // Orchid
        return stem('M25 61Q31 43 19 26') + leaves('M25 60Q10 59 3 33Q14 41 25 60M24 61Q32 31 45 29Q35 37 24 61')
          + bloom(18,26,.93,4)
      case 6: // Chrysanthemum
        return stem('M24 60L24 27') + leaves('M24 54Q7 56 5 41Q20 42 24 54M24 49Q38 47 41 36Q26 35 24 49')
          + bloom(23,29,1.14,11)
      case 7: // Bamboo
        return stem('M12 61L30 23M17 51L10 29M23 40L40 33')
          + leaves('M29 26Q26 17 15 16Q22 26 29 26M27 35Q44 28 41 20Q31 23 27 35M13 39Q2 36 3 23Q9 26 13 39M17 52Q32 43 43 55Q30 57 17 52')
    }
  }
  return `<svg viewBox="0 0 48 64">
    <g fill="${ink}" font-size="19" font-weight="bold">
      <text x="1" y="16">${number}</text><text x="28" y="16">${glyphs[t-27]}</text>
    </g>
    ${picture()}
  </svg>`
}

export function label(t, zh) {
  if (t >= 27) return zh ? glyphs[t-27] : honors[t-27]
  const suit = Math.floor(t / 9)
  return zh ? digits[t%9] + '萬筒索'[suit] : (t%9+1) + ' ' + ['characters','dots','bamboo'][suit]
}

function face(t) {
  const n = t % 9
  if (t < 9) return `<b>${n === 4 ? '伍' : digits[n]}</b><b class="red">萬</b>`
  if (t >= 34) return bonus(t)
  if (t === 33) return '<svg viewBox="0 0 48 64"><path fill="none" stroke="#143981" stroke-width="2.8" d="M5 4H43V60H5ZM5 14L14 4M34 4L43 14M43 50L34 60M14 60L5 50"/></svg>'
  if (t >= 27) return `<b class="honor ${t === 31 ? 'red' : t === 32 ? 'green' : ''}">${glyphs[t-27]}</b>`
  if (t === 18) return '<svg viewBox="-54 -69 108 138"><use href="/emblem.svg#sparrow"/></svg>'
  return `<svg viewBox="0 0 48 64">${t < 18 ? dots(n+1) : bamboo(n+1)}</svg>`
}

const faces = Array.from({ length: 42 }, (_, t) => face(t))

export function tile(t, zh, extra = '') {
  if (t === null) return '<span class="tile back"></span>'
  return `<span class="tile ${extra}" data-tile="${t}" title="${label(t, zh)}">${faces[t]}</span>`
}
