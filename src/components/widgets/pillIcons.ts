export const PILL_WIDGET_ICONS = {
  nowPlayingIdle: 'i-ph-music-notes-duotone',
  github: 'i-ph-github-logo-duotone',
  simkl: 'i-ph-film-slate-duotone',
  location: 'i-ph-map-pin-duotone',
  time: 'i-ph-clock-duotone',
} as const

// Icon sizes are deliberately not utilities here: classes that only exist in a
// constants module aren't reliably generated. Each widget sizes its own icon in
// its <style> (glyphs differ in built-in padding, so sizes are tuned per icon).
export const PILL_WIDGET_ICON_CLASSES = {
  nowPlayingIdle: PILL_WIDGET_ICONS.nowPlayingIdle,
  github: `${PILL_WIDGET_ICONS.github} shrink-0`,
  simkl: `${PILL_WIDGET_ICONS.simkl} shrink-0`,
  location: `${PILL_WIDGET_ICONS.location} shrink-0`,
  time: `${PILL_WIDGET_ICONS.time} shrink-0`,
} as const

export const PILL_WIDGET_ICON_SAFE_LIST = Object.values(PILL_WIDGET_ICONS)
