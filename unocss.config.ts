import {
  defineConfig,
  presetWind3,
  presetAttributify,
  presetIcons,
  presetWebFonts,
  transformerDirectives,
  transformerVariantGroup,
} from 'unocss'
import { createLocalFontProcessor } from '@unocss/preset-web-fonts/local'

import { UI } from './src/config'
import usesData from './src/data/uses.json' with { type: 'json' }
import colophonData from './src/data/colophon.json' with { type: 'json' }
import { PILL_WIDGET_ICON_SAFE_LIST } from './src/components/widgets/pillIcons'
import { WEATHER_ICON_CLASSES } from './src/utils/weather'

const { internalNavs, socialLinks } = UI

interface CardSection {
  categories: { items: { icon: string; btnClass: string }[] }[]
}

const cardIcons = (data: CardSection[]) =>
  data.flatMap((s) => s.categories.flatMap((c) => c.items.map((i) => i.icon)))
const cardClasses = (data: CardSection[]) =>
  data.flatMap((s) =>
    s.categories.flatMap((c) =>
      c.items.map((i) => `card-${i.btnClass.replace('btn-', '')}`)
    )
  )
const navIcons = [...internalNavs, ...socialLinks].flatMap((item) =>
  'icon' in item ? [item.icon] : []
)

export default defineConfig({
  // Pre-scan all source files at startup so __uno.css is populated before the first page request
  // (avoids the initial FOUC where utility classes arrive late via HMR)
  content: {
    filesystem: [
      './src/**/*.{astro,ts,tsx}',
      './src/{content,pages}/**/*.{md,mdx}',
    ],
  },

  // will be deep-merged to the default theme
  extendTheme: (theme) => {
    return {
      ...theme,
      breakpoints: {
        ...theme.breakpoints,
        lgp: '1128px',
      },
    }
  },

  // define utility classes and the resulting CSS
  rules: [],

  // combine multiple rules as utility classes
  shortcuts: [
    [
      /^(\w+)-transition(?:-(\d+))?$/,
      (match) =>
        `transition-${match[1] === 'op' ? 'opacity' : match[1]} duration-${match[2] ? match[2] : '300'} ease-in-out`,
    ],
    // The item's own color, which UsesSection.astro shows on hover. Grey ones
    // have none, so they stay with the sky's.
    [
      /^card-(\w+)$/,
      ([_, color], { theme }) => {
        const shades = theme.colors?.[color!]
        const own =
          typeof shades === 'object' && color !== 'slate' && color !== 'zinc'
            ? `[--own:${shades[600]}] dark:[--own:${shades[400]}]`
            : ''
        return `flex items-start gap-3 px-4 py-3 sm:py-3.5 border border-[#8884]! rounded-xl no-underline! ${own}`
      },
    ],
  ],

  // presets are partial configurations
  presets: [
    presetWind3(),
    presetAttributify({
      strict: true,
      prefix: 'u-',
      prefixedOnly: false,
    }),
    presetIcons({
      extraProperties: {
        'display': 'inline-block',
        'height': '1.2em',
        'width': '1.2em',
        'vertical-align': 'text-bottom',
      },
      customizations: {
        // These two slide their parts past the edge of the <symbol> holding
        // them, which clips: the cloud and the fog lines lost their ends.
        customize(defaults, icon, name) {
          if (name === 'meteocons:overcast' || name === 'meteocons:fog')
            icon.body = icon.body.replaceAll(
              '<symbol ',
              '<symbol overflow="visible" '
            )
          return defaults
        },
      },
    }),
    presetWebFonts({
      fonts: {
        // italic: real Inter italics for subtitles/captions instead of the
        // browser's synthesized slant
        sans: {
          name: 'Inter',
          weights: ['400', '500', '600', '800'],
          italic: true,
        },
        mono: 'DM Mono:400,600',
        condensed: 'Roboto Condensed',
      },
      // Self-hosted, and both halves are committed: the font files in
      // public/assets/fonts and Google's stylesheet in plugins/fonts, so builds
      // need no network. After changing `fonts` above, build once to download the
      // new ones, delete the stylesheet and files no longer used, and commit.
      processors: createLocalFontProcessor({ cacheDir: 'plugins/fonts' }),
    }),
  ],

  extractors: [
    {
      // The attributify preset stops reading a class={`…`} at the first `}`, and
      // took what follows a `${…}` for attributes. The dev server then had no
      // rule for those classes, though the build did.
      name: 'classes-after-a-value',
      extract: ({ code }) =>
        [...code.matchAll(/\bclass=\{`([^`]*)`\}/g)].flatMap(([, classes]) =>
          classes!.split(/[\s'"${}]+/)
        ),
    },
  ],

  // provides a unified interface to transform source code in order to support conventions
  transformers: [transformerDirectives(), transformerVariantGroup()],

  // work around the limitation of dynamically constructed utilities
  // https://unocss.dev/guide/extracting#limitations
  safelist: [
    ...navIcons,

    /* UsesSection cards — derived from data files, auto-update when data changes */
    ...cardIcons(usesData),
    ...cardClasses(usesData),
    ...cardIcons(colophonData),
    ...cardClasses(colophonData),

    /* BaseLayout, TagSidebar, TocSidebar — skip-link and panel toggles */
    'focus:not-sr-only',
    'focus:fixed',
    'focus:start-1',
    'focus:top-1.5',
    'focus:op-20',

    /* Toc */
    'i-ph-list-bullets-duotone',

    /* Pill widgets — classes are set through constants in src/components/widgets/pillIcons.ts */
    ...PILL_WIDGET_ICON_SAFE_LIST,

    /* MusicIcon — the floating notes are created in JS at runtime */
    'i-ph-music-notes-fill',
    'i-ph-music-note-fill',
    'i-ph-star-four-fill',

    /* LocationTimeWidget — derived from src/utils/weather.ts */
    ...WEATHER_ICON_CLASSES,
  ],
})
