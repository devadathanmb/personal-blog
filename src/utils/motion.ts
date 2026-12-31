/** Makes a change that can give an element another height, and lets what is below
    it glide to its new place rather than jump. */
export function glideHeight(el: HTMLElement, change: () => void) {
  const before = el.offsetHeight
  change()
  const after = el.offsetHeight
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (before === after || isStill) return
  el.animate([{ height: `${before}px` }, { height: `${after}px` }], {
    duration: 600,
    easing: 'ease-in-out',
  })
}
