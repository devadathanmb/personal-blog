/** @type {import('stylelint').Config} */
export default {
  overrides: [{ files: ['**/*.astro'], customSyntax: 'postcss-html' }],
  reportDescriptionlessDisables: true,
  reportNeedlessDisables: true,
  rules: {
    'declaration-no-important': [
      true,
      {
        message:
          'Remove !important. Check which selector wins and whether the default belongs in the base layer (src/styles/index.css).',
      },
    ],
    'media-feature-range-notation': 'context',
    'media-feature-name-unit-allowed-list': [
      { width: ['px', 'rem'] },
      {
        message:
          'Use rem when the layout depends on text fitting, or px to match a utility breakpoint.',
      },
    ],
    'no-duplicate-selectors': true,
    'declaration-block-no-duplicate-properties': [
      true,
      // `height: 100vh; height: 100lvh`
      { ignore: ['consecutive-duplicates-with-different-syntaxes'] },
    ],
    'declaration-block-no-shorthand-property-overrides': true,
    'property-no-unknown': true,
    'selector-pseudo-class-no-unknown': [
      true,
      { ignorePseudoClasses: ['global'] },
    ],
    'block-no-empty': true,
  },
}
