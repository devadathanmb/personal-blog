import { globSync, readFileSync } from 'node:fs'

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

import usesData from './src/data/uses.json' with { type: 'json' }
import colophonData from './src/data/colophon.json' with { type: 'json' }

interface CardSection {
  categories: { items: { btnClass: string }[] }[]
}

/** Icons named in scripts and data, where a build doesn't look for classes. */
const icons = globSync('src/**/*.{astro,ts,json}').flatMap(
  (file) => readFileSync(file, 'utf8').match(/(?<![\w-])i-[a-z][\w:?-]+/g) ?? []
)

/** What UsesSection.astro makes of each `btnClass`. */
const cardClasses = [...usesData, ...colophonData].flatMap(
  (section: CardSection) =>
    section.categories.flatMap(({ items }) =>
      items.map(({ btnClass }) => btnClass.replace('btn-', 'card-'))
    )
)

export default defineConfig({
  // Read everything as the dev server starts, or the first page comes without styles.
  content: { filesystem: ['./src/**/*.{astro,ts,md,mdx}'] },

  // Stylelint sees authored CSS, but utility modifiers add declarations at build time.
  postprocess({ selector, entries }) {
    if (entries.some(([, value]) => /!important\s*$/i.test(String(value))))
      throw new Error(
        `Remove !important from ${selector}; check the matching rules in the cascade.`
      )
  },

  extendTheme: (theme) => {
    return {
      ...theme,
      breakpoints: {
        ...theme.breakpoints,
        lgp: '1128px',
      },
    }
  },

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
        return `flex items-start gap-3 px-4 py-3 sm:py-3.5 border border-[#8884] rounded-xl ${own}`
      },
    ],
  ],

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

  transformers: [transformerDirectives(), transformerVariantGroup()],

  safelist: [...icons, ...cardClasses],
})
