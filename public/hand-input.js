const cardAt = node => node?.closest?.('.hand .card') ?? undefined
const indexOf = card => Number(card.dataset.index)

// The rack is replaced on every new table snapshot. Delegate to its stable
// parent and let the renderer cancel any contact with the old buttons.
export function bindHandInput(root, activate, onPreview) {
  let current, contact, directTouch = false

  function preview(card) {
    if (card === current) return
    current?.classList.remove('highlighted','inspected')
    current = card
    // A locked tile can still be inspected, including between turns.
    current?.classList.add(current.disabled ? 'inspected' : 'highlighted')
    onPreview?.(card ? indexOf(card) : undefined)
  }

  root.addEventListener('pointerover', e => {
    if (e.pointerType === 'mouse' && !contact) preview(cardAt(e.target))
  })
  root.addEventListener('pointerout', e => {
    if (e.pointerType === 'mouse' && !contact) preview(cardAt(e.relatedTarget))
  })
  root.addEventListener('focusin', e => {
    if (e.target.matches(':focus-visible')) preview(cardAt(e.target))
  })
  root.addEventListener('focusout', e => {
    if (!contact && cardAt(e.target)) preview()
  })

  root.addEventListener('pointerdown', e => {
    directTouch = e.pointerType !== 'mouse'
    if (!directTouch) return
    const card = cardAt(e.target)
    // A swipe can start between tiles or on a dimmed tile in Ding mode.
    const capture = card && !card.disabled ? card : e.target.closest('.hand')
    if (!e.isPrimary || !capture || e.button !== 0) {
      contact = undefined
      preview()
      return
    }
    capture.setPointerCapture(e.pointerId)
    contact = {id:e.pointerId, card, x:e.clientX, y:e.clientY, moved:!card || card.disabled}
    preview(card)
  })

  function track(e) {
    if (!contact || contact.id !== e.pointerId) return
    // Capture keeps events on the first card. Hit testing in viewport
    // coordinates also works when CSS rotates a portrait phone's table.
    const card = cardAt(root.ownerDocument.elementFromPoint(e.clientX,e.clientY))
    if (card !== contact.card || Math.hypot(e.clientX-contact.x,e.clientY-contact.y) > 8) {
      contact.moved = true
    }
    preview(card)
    if (e.type === 'pointerup') {
      const tap = !contact.moved
      contact = undefined
      if (tap) activate(indexOf(card))
    }
  }
  function cancel(e) {
    if (!contact || e.pointerId !== contact.id) return
    contact = undefined
    preview()
  }
  root.addEventListener('pointermove', track)
  root.addEventListener('pointerup', track)
  root.addEventListener('pointercancel', cancel)
  root.addEventListener('lostpointercapture', cancel)
  root.addEventListener('click', e => {
    // Touch and pen already finished on pointerup. Preserve native button
    // activation from the keyboard or assistive technology (detail zero).
    const card = cardAt(e.target)
    if (card && !card.disabled && (!directTouch || e.detail === 0)) activate(indexOf(card))
  })

  return function reset() {
    contact = undefined
    preview()
  }
}
