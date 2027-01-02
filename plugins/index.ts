import { visit } from 'unist-util-visit'

import remarkMath from 'remark-math'
import remarkReadingTime from './remark-reading-time'
import remarkHasMath from './remark-has-math'
import remarkGenerateOgImage from './remark-generate-og-image'

import { rehypeHeadingIds } from '@astrojs/markdown-remark'
import rehypeCallouts from 'rehype-callouts'
import rehypeKatex from 'rehype-katex'
import rehypeExternalLinks from 'rehype-external-links'
import rehypeAutolinkHeadings from 'rehype-autolink-headings'
// @ts-expect-error(rehype-wrap-all is not typed)
import rehypeWrapAll from 'rehype-wrap-all'

import type { RemarkPlugins, RehypePlugins } from 'astro'
import type { CreateProperties } from 'rehype-external-links'

type Element = Parameters<CreateProperties>[0]

export const remarkPlugins: RemarkPlugins = [
  remarkMath,
  remarkHasMath,
  remarkReadingTime,
  remarkGenerateOgImage,
]

function hasImage(el: Element): boolean {
  let found = false
  visit(el, 'element', ({ tagName }) => {
    if (tagName === 'img') found = true
  })
  return found
}

/** A small arrow after links that open in a new tab, but not after pictures. */
const newTabArrow = {
  content: (el: Element) =>
    hasImage(el) ? null : ({ type: 'text', value: '' } as const),
  contentProperties: (el: Element) =>
    hasImage(el)
      ? null
      : {
          'u-i-ph-arrow-up-right': true,
          'className': ['new-tab-icon'],
          'aria-hidden': 'true',
        },
}

export const rehypePlugins: RehypePlugins = [
  rehypeHeadingIds,
  rehypeKatex,
  [
    rehypeCallouts,
    {
      theme: 'vitepress',
    },
  ],
  [
    rehypeExternalLinks,
    {
      ...newTabArrow,
      target: '_blank',
      rel: 'noopener noreferrer',
      properties: { ariaDescribedBy: ['new-tab-notice'] },
    },
  ],
  [
    rehypeAutolinkHeadings,
    {
      behavior: 'append',
      properties: (el: Parameters<CreateProperties>[0]) => {
        let content = ''
        visit(el, 'text', (textNode) => {
          content += textNode.value
        })
        return {
          'class': 'header-anchor',
          'tab-index': 0,
          'aria-hidden': 'false',
          'aria-label': content ? `Link to ${content}` : undefined,
          // Or search results would have a # in them.
          'data-pagefind-ignore': '',
        }
      },
      content: {
        type: 'text',
        value: '#',
      },
    },
  ],
  [
    rehypeWrapAll,
    {
      selector: 'table',
      wrapper: 'div',
    },
  ],
]
