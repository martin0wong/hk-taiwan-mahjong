import { groups, entries } from './fan.js'

export function exchangeSelector(t, mode = 'off', editable = false) {
  const modes = {off:t('Off','不換牌'),single:t('Single die · 3 tiles','單骰換三張'),
    fixed:t('Fixed · 3 tiles','固定換三張'),dice:t('Blue die · 1–6 tiles','藍骰決定 · 一至六張')}
  return `<label class="advanced exchange-mode">${t('Opening exchange','開局換牌')}
    <select name="exchangeMode" ${editable ? '' : 'disabled'}>
      ${Object.entries(modes).map(([key,label]) =>
        `<option value="${key}" ${key === mode ? 'selected' : ''}>${label}</option>`).join('')}
    </select>
  </label>`
}

// Reuse the table for value overrides and per-hand counts. Only the server
// can price those counts, using the values locked at the time of the deal.
export function openEditor({dialog, modal, t, room, review, winner, save}) {
  const host = room?.host === room?.seat && !!room
  const editable = host && (!room.game || room.game.result)
  const settings = room?.settings ?? {custom:false,values:{}}
  const values = review ? room.handValues : settings.values
  const counts = review ? Object.fromEntries(room.score.byWinner[winner].lines.map(l => [l.key,l.count])) : {}
  const title = review ? t('Review hand','核對今鋪') : t('Scoring table','番數表')
  const help = review
    ? t('Edit how many times each item counts for this hand. The room values stay fixed.','調整今鋪每項計幾次，不會更改房間番數。')
    : editable ? t('Changes apply to everyone from the next deal. Switching off keeps your edits saved.','由下一鋪起全枱生效。關閉自訂可用預設番數，並保留自訂值。')
      : t('Room values are set by the host before the deal.','由房主在開牌前設定全枱番數。')
  const rows = groups.map(([zh,en,list],i) => {
    const items = entries.filter(e => list.some(([id]) => id === e.id))
    return `<details ${i === 0 ? 'open' : ''}>
      <summary>${zh} ${t(' · '+en,'')}</summary>
      ${items.map(e => {
        const value = values[e.key] ?? e.value
        const number = review ? counts[e.key] ?? 0 : value
        return `<label class="fan-row" data-search="${e.zh} ${e.en.toLowerCase()}">
          <span>${e.zh}${t('<small>'+e.en+'</small>','')}</span>
          <small>${review ? value + t(' fan ×',' 番 ×') : t('Default ','預設 ')+e.value}</small>
          <input type="number" required min="0" max="${review ? 8 : 9999}" step="1" inputmode="numeric"
            data-key="${e.key}" data-base="${e.value}" value="${number}" ${editable ? '' : 'disabled'}>
        </label>`
      }).join('')}
    </details>`
  }).join('')
  const toggle = editable && !review
  modal(title,`<form id="editor">
    <p>${help}</p>
    ${toggle ? `<label class="advanced"><input type="checkbox" role="switch" name="custom" ${settings.custom ? 'checked' : ''}>
      ${t('Advanced · Custom values','進階設定 · 自訂番數')}</label>` : ''}
    ${review ? '' : `<label class="advanced"><input type="checkbox" role="switch" name="oneRob"
      ${settings.oneRob !== false ? 'checked' : ''} ${toggle ? '' : 'disabled'}>
      ${t('一搶七 · Last flower can beat seven','一搶七 · 摸到尾花可食七花嗰家')}</label>
    <label class="advanced"><input type="checkbox" role="switch" name="missingWithHonors"
      ${settings.missingWithHonors ? 'checked' : ''} ${toggle ? '' : 'disabled'}>
      ${t('缺一門 · Allow winds and dragons','缺一門 · 容許字牌')}</label>
    ${exchangeSelector(t,settings.exchangeMode,toggle)}`}
    <input type="search" placeholder="${t('Find a hand · 搜尋牌型','搜尋牌型')}" aria-label="${t('Search','搜尋')}">
    <div class="fan-list">${rows}<p hidden>${t('No matches','找不到牌型')}</p></div>
    <div class="error" role="alert"></div>
    ${editable ? `<footer>
      <button type="button" class="plain">${review ? t('Use automatic','恢復自動') : t('Reset defaults','恢復預設')}</button>
      <button class="primary" type="submit">${review ? t('Apply counts','更新次數') : t('Save','儲存')}</button>
    </footer>` : ''}
  </form>`)
  const form = dialog.querySelector('#editor')
  if (review) dialog.querySelector('h2').textContent += ' · ' + room.names[winner]
  const fields = [...form.querySelectorAll('[data-key]')]
  const custom = form.elements.custom
  const search = form.querySelector('[type=search]')
  const list = form.querySelector('.fan-list')
  function mark(input) {
    input.closest('label').classList.toggle('changed',review ? input.valueAsNumber > 0 : input.value !== input.dataset.base)
  }
  function refresh() {
    const active = custom?.checked ?? settings.custom
    for (const input of fields) {
      if (!review) {
        input.disabled = !editable || !active
        input.value = active ? valuesDraft[input.dataset.key] : input.dataset.base
      }
      mark(input)
    }
  }
  const valuesDraft = Object.fromEntries(fields.map(f => [f.dataset.key,f.value]))
  refresh()
  custom?.addEventListener('change',refresh)
  form.addEventListener('input',e => {
    if (!e.target.dataset.key) return
    valuesDraft[e.target.dataset.key] = e.target.value
    mark(e.target)
  })
  search.oninput = () => {
    const q = search.value.trim().toLowerCase()
    for (const section of list.querySelectorAll('details')) {
      const category = section.querySelector('summary').textContent.toLowerCase().includes(q)
      for (const row of section.querySelectorAll('label')) row.hidden = !category && !row.dataset.search.includes(q)
      section.hidden = !section.querySelector('label:not([hidden])')
      section.open = q ? !section.hidden : section === list.firstElementChild
    }
    list.querySelector('p').hidden = !!list.querySelector('details:not([hidden])')
    list.scrollTop = 0
  }
  form.addEventListener('invalid', e => {
    search.value = ''
    search.oninput()
    e.target.closest('details').open = true
  },true)
  if (!editable) return
  form.querySelector('footer .plain').onclick = () => {
    if (review) return save('review',{winner,awards:null})
    for (const f of fields) valuesDraft[f.dataset.key] = f.dataset.base
    custom.checked = false
    form.elements.oneRob.checked = true
    form.elements.missingWithHonors.checked = false
    form.elements.exchangeMode.value = 'off'
    refresh()
  }
  form.onsubmit = e => {
    e.preventDefault()
    e.stopPropagation()
    if (review) {
      const awards = Object.fromEntries(fields.filter(f => f.valueAsNumber).map(f => [f.dataset.key,f.valueAsNumber]))
      save('review',{winner,awards})
    } else {
      const values = {}
      for (const f of fields) {
        const n = Number(valuesDraft[f.dataset.key])
        if (Number.isInteger(n) && n >= 0 && n <= 9999 && n !== Number(f.dataset.base)) values[f.dataset.key] = n
      }
      save('settings',{custom:custom.checked,values,oneRob:form.elements.oneRob.checked,
        missingWithHonors:form.elements.missingWithHonors.checked,exchangeMode:form.elements.exchangeMode.value})
    }
  }
}
