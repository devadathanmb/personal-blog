/** Makes a change that can give an element another height, and lets what is below
    it glide to its new place rather than jump. */
export function glideHeight(el: HTMLElement, change: () => void) {
  const before = el.offsetHeight
  change()
  const after = el.offsetHeight
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (before === after || isStill) return
  // New lines wait below the edge until there is room for them. Above and beside it
  // nothing is cut, as notes rise from a song there.
  const glide = { minHeight: '0', clipPath: 'inset(-100vh -100vw 0)' }
  el.animate(
    [
      { ...glide, height: `${before}px` },
      { ...glide, height: `${after}px` },
    ],
    { duration: 600, easing: 'ease-in-out' }
  )
}
