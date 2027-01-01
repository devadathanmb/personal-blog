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
          'Not needed: a class on an element, or a <style> in its component, already wins over the global styles. They are in layers (src/styles/index.css).',
      },
    ],
    'media-feature-range-notation': 'context',
    'media-feature-name-unit-allowed-list': [
      { width: 'px' },
      {
        message: 'In px, like the md: and lt-md: of classes: 640, 768 or 1128.',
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
