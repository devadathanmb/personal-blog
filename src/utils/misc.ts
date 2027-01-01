/** Keeps the page still behind a panel, without a jump where the scrollbar was. */
export function lockScroll() {
  const bodyEl = document.body

  const scrollbarWidth = window.innerWidth - bodyEl.clientWidth
  if (scrollbarWidth > 0) bodyEl.style.paddingRight = `${scrollbarWidth}px`
  bodyEl.style.overflow = 'hidden'
}

export function unlockScroll() {
  const bodyEl = document.body

  bodyEl.style.removeProperty('overflow')
  bodyEl.style.removeProperty('padding-right')
}

/** Calls back once the page has nothing better to do. Safari can't tell. */
export function onIdle(callback: () => void) {
  if ('requestIdleCallback' in window) requestIdleCallback(callback)
  else setTimeout(callback, 1)
}

/** Opens or closes a panel, or the backdrop behind it, in its own animation. */
export function toggleFadeEffect(elementId: string, visible: boolean) {
  const element = document.getElementById(elementId)
  if (!element) return
  for (const button of document.querySelectorAll(
    `button[aria-controls="${elementId}"][aria-expanded]`
  ))
    button.setAttribute('aria-expanded', String(visible))

  if (visible) {
    element.classList.remove('hidden', 'fade-out')
    if (elementId === 'backdrop') lockScroll()
    if (window.matchMedia('(prefers-reduced-motion)').matches) return
    element.classList.add('fade-in')
  } else {
    if (window.matchMedia('(prefers-reduced-motion)').matches) {
      element.classList.add('hidden')
      if (elementId === 'backdrop') unlockScroll()
      return
    }
    element.classList.remove('fade-in')
    element.classList.add('fade-out')
    const finish = (event: AnimationEvent) => {
      // Animations inside the element bubble up here too.
      if (event.target !== element) return
      element.removeEventListener('animationend', finish)
      // Opened again before it had finished closing.
      if (!element.classList.contains('fade-out')) return
      element.classList.remove('fade-out')
      element.classList.add('hidden')
      if (elementId === 'backdrop') unlockScroll()
    }
    element.addEventListener('animationend', finish)
  }
}
