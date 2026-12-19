import { groups, entries } from './fan.js'

export function exchangeSelector(t, mode = 'off', editable = false) {
  const modes = {off:t('Off','不換牌'),fixed:t('1 die · 3 tiles','單骰 · 固定換三張'),
    dice:t('3 dice · 1–6 tiles','三骰 · 換一至六張')}
  if (mode === 'single') mode = 'fixed'
  return `<label class="advanced exchange-mode">${t('Opening exchange','開局換牌')}
    <select name="exchangeMode" ${editable ? '' : 'disabled'}>
      ${Object.entries(modes).map(([key,label]) =>
        `<option value="${key}" ${key === mode ? 'selected' : ''}>${label}</option>`).join('')}
    </select>
  </label>`
}

const categories = new Map(groups.flatMap(([zh,en,rows]) => rows.map(([id]) => [id,{zh,en}])))

// Keep the catalog order within each block. A count edit never moves its own control.
export function fanList(t, values, {counts, baseline = counts, winner} = {}) {
  const priority = e => counts[e.key] ? 0 : baseline[e.key] ? 1 : 2
  const ordered = counts ? [...entries].sort((a,b) => priority(a) - priority(b)) : entries
  const rows = ordered.map(e => {
    const category = categories.get(e.id)
    const zh = category.zh + ' · ' + e.zh
    const en = category.en + ' · ' + e.en
    const id = `${counts ? 'award-' + winner : 'value'}-${e.key}`
    const value = values[e.key] ?? e.value
    const number = counts ? counts[e.key] ?? 0 : value
    const base = counts ? baseline[e.key] ?? 0 : e.value
    const field = `<input id="${id}" type="number" required min="0" max="${counts ? 8 : 9999}" step="1" inputmode="numeric"
      data-key="${e.key}" data-base="${base}" value="${number}">`
    return `<div class="fan-row" data-search="${zh} ${en.toLowerCase()}">
      <label for="${id}">${zh}${t('<small>'+en+'</small>','')}</label>
      ${counts ? `<small class="fan-price">${value} ${t('fan','番')}<b>${t('Was ','原本 ')}${base}</b></small>
        <div class="fan-counter">
          <button type="button" data-step="-1" aria-label="${t('Decrease '+en,'減少'+zh)}">−</button>
          ${field}
          <button type="button" data-step="1" aria-label="${t('Increase '+en,'增加'+zh)}">+</button>
        </div>` : `<small>${t('Default ','預設 ')}${base}</small>${field}`}
    </div>`
  }).join('')
  return `<input type="search" placeholder="${t('Find a hand · 搜尋牌型','搜尋牌型')}" aria-label="${t('Search','搜尋')}">
    <div class="fan-list">${rows}<p hidden>${t('No matches','找不到牌型')}</p></div>`
}

function bindFanList(form) {
  const search = form.querySelector('[type=search]')
  const list = form.querySelector('.fan-list')
  const rows = [...list.querySelectorAll('.fan-row')]
  search.oninput = () => {
    const terms = search.value.trim().toLowerCase().split(/[\s·]+/)
    for (const row of rows) row.hidden = !terms.every(term => row.dataset.search.includes(term))
    list.querySelector('p').hidden = rows.some(row => !row.hidden)
    list.scrollTop = 0
  }
  search.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) e.preventDefault()
  }
  form.addEventListener('invalid', e => {
    if (!e.target.closest('.fan-row')?.hidden) return
    search.value = ''
    search.oninput()
  },true)
  return [...list.querySelectorAll('[data-key]')]
}

export function openEditor({dialog, modal, t, room, save}) {
  const editable = room && room.host === room.seat && (!room.game || room.game.result)
  const settings = room?.settings ?? {custom:false,values:{}}
  const help = editable
    ? t('Changes apply to everyone from the next deal. Switching off keeps your edits saved.','由下一鋪起全枱生效。關閉自訂可用預設番數，並保留自訂值。')
    : t('Room values are set by the host before the deal.','由房主在開牌前設定全枱番數。')
  modal(t('Scoring table','番數表'),`<form id="editor">
    <p>${help}</p>
    ${editable ? `<label class="advanced"><input type="checkbox" role="switch" name="custom" ${settings.custom ? 'checked' : ''}>
      ${t('Advanced · Custom values','進階設定 · 自訂番數')}</label>` : ''}
    <label class="advanced"><input type="checkbox" role="switch" name="oneRob"
      ${settings.oneRob !== false ? 'checked' : ''} ${editable ? '' : 'disabled'}>
      ${t('一搶七 · Last flower can beat seven','一搶七 · 摸到尾花可食七花嗰家')}</label>
    <label class="advanced"><input type="checkbox" role="switch" name="missingWithHonors"
      ${settings.missingWithHonors ? 'checked' : ''} ${editable ? '' : 'disabled'}>
      ${t('缺一門 · Allow winds and dragons','缺一門 · 容許字牌')}</label>
    ${exchangeSelector(t,settings.exchangeMode,editable)}
    ${fanList(t,settings.values)}
    <div class="error" role="alert"></div>
    ${editable ? `<footer>
      <button type="button" class="plain">${t('Reset defaults','恢復預設')}</button>
      <button class="primary" type="submit">${t('Save','儲存')}</button>
    </footer>` : ''}
  </form>`)
  const form = dialog.querySelector('#editor')
  const fields = bindFanList(form)
  const custom = form.elements.custom
  const valuesDraft = Object.fromEntries(fields.map(f => [f.dataset.key,f.value]))
  function mark(input) {
    input.closest('.fan-row').classList.toggle('changed',input.value !== input.dataset.base)
  }
  function refresh() {
    const active = custom?.checked ?? settings.custom
    for (const input of fields) {
      input.disabled = !editable || !active
      input.value = active ? valuesDraft[input.dataset.key] : input.dataset.base
      mark(input)
    }
  }
  refresh()
  if (!editable) return
  custom.addEventListener('change',refresh)
  form.addEventListener('input',e => {
    if (!e.target.dataset.key) return
    valuesDraft[e.target.dataset.key] = e.target.value
    mark(e.target)
  })
  form.querySelector('footer .plain').onclick = () => {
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
    const values = {}
    for (const f of fields) {
      const n = Number(valuesDraft[f.dataset.key])
      if (Number.isInteger(n) && n >= 0 && n <= 9999 && n !== Number(f.dataset.base)) values[f.dataset.key] = n
    }
    save('settings',{custom:custom.checked,values,oneRob:form.elements.oneRob.checked,
      missingWithHonors:form.elements.missingWithHonors.checked,exchangeMode:form.elements.exchangeMode.value})
  }
}

// Start from the table's current review, even if the report compares it to
// the original calculation. Two different sets of awards can cost the same.
export function handDraft(room,winner,report = false) {
  const canApply = room.host === room.seat && !room.score.closed
  const publish = report && room.reporting === 'automatic' && !room.game.reported?.[winner]
  const counts = Object.fromEntries(room.score.byWinner[winner].lines.map(l => [l.key,l.count]))
  const baseline = report ? room.game.automaticAwards[winner] : {...counts}
  const price = awards => entries.reduce((sum,e) => sum + (room.handValues[e.key] ?? e.value) * (awards[e.key] ?? 0),0)
  return {
    counts, baseline, canApply, publish, original:price(baseline),
    get total() { return price(counts) },
    get changed() { return entries.some(({key}) => (counts[key] ?? 0) !== (baseline[key] ?? 0)) },
    payload(apply) {
      if (report ? !this.changed : !canApply) return null
      const payload = {winner,awards:{...counts}}
      return report ? {...payload,publish,apply:canApply && !!apply} : payload
    },
  }
}

export function openHandEditor({container,room,t,winner,report = false,save,cancel}) {
  const draft = handDraft(room,winner,report)
  const {counts,baseline,canApply,original} = draft
  const submitText = !report ? t('Apply counts','更新次數') : draft.publish
    ? t('Finish report','提交報告') : t('Prepare GitHub draft','準備 GitHub 草稿')
  container.innerHTML = `<form class="hand-editor" data-seat="${winner}">
    <div class="fan-total"><span>${report ? t('Automatic','自動計番') : t('Fan subtotal','牌型小計')}</span>
      <output aria-live="polite"></output></div>
    ${fanList(t,room.handValues,{counts,baseline,winner})}
    <div class="error" role="alert"></div>
    <footer>
      ${canApply && report ? `<label><input type="checkbox" name="apply" checked>${t('Apply to this hand','同時更新今鋪')}</label>` : ''}
      ${canApply && !report ? `<button type="button" class="plain" name="automatic">${t('Use automatic','恢復自動')}</button>` : ''}
      <button type="button" class="plain" name="cancel">${t('Cancel','取消')}</button>
      ${canApply || report ? `<button type="submit" class="primary">${submitText}</button>` : ''}
    </footer>
  </form>`
  const form = container.querySelector('form')
  const fields = bindFanList(form)
  const submit = form.querySelector('[type=submit]')
  const output = form.querySelector('output')
  function update(field) {
    const key = field.dataset.key
    const count = field.valueAsNumber || 0
    if (count) counts[key] = count
    else delete counts[key]
    const row = field.closest('.fan-row')
    row.classList.toggle('counted',count > 0)
    row.classList.toggle('changed',count !== Number(field.dataset.base))
    row.querySelector('[data-step="-1"]').disabled = !submit || count <= 0
    row.querySelector('[data-step="1"]').disabled = !submit || count >= 8
    field.disabled = !submit
  }
  function refresh() {
    output.value = (draft.changed ? original + ' → ' + draft.total : original) + t(' fan',' 番')
    if (report) submit.disabled = !draft.changed
  }
  for (const field of fields) update(field)
  refresh()
  form.elements.cancel.onclick = cancel
  if (form.elements.automatic) form.elements.automatic.onclick = () => save('review',{winner,awards:null})
  form.onclick = e => {
    const button = e.target.closest('[data-step]')
    if (!button) return
    const field = button.parentElement.querySelector('input')
    field.stepUp(Number(button.dataset.step))
    update(field)
    refresh()
  }
  form.oninput = e => {
    if (!e.target.dataset.key) return
    update(e.target)
    refresh()
  }
  // The mobile keyboard's Done key should never publish an issue.
  if (report) form.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches('input')) e.preventDefault()
  }
  form.onsubmit = e => {
    e.preventDefault()
    e.stopPropagation()
    if (!submit || submit.disabled) return
    const payload = draft.payload(form.elements.apply?.checked)
    if (payload) save(report ? 'report' : 'review',payload)
  }
  return form
}
