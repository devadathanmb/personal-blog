import { visit } from 'unist-util-visit'

import remarkDirective from 'remark-directive'
import remarkDirectiveSugar from 'remark-directive-sugar'
import remarkImgattr from 'remark-imgattr'
import remarkMath from 'remark-math'
import remarkKeepTimes from './remark-keep-times'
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

import { UI, FEATURES } from '../src/config'
import { getFeature } from '../src/utils/features'

import type { RemarkPlugins, RehypePlugins } from 'astro'
import type { PropertiesFromTextDirective } from 'remark-directive-sugar'
import type { CreateProperties } from 'rehype-external-links'

export const remarkPlugins: RemarkPlugins = [
  // https://github.com/remarkjs/remark-directive
  remarkDirective,
  remarkKeepTimes,
  // https://github.com/lin-stephanie/remark-directive-sugar
  [
    remarkDirectiveSugar,
    {
      badge: {
        presets: {
          n: { text: 'NEW' },
          a: { text: 'ARTICLE' },
          v: { text: 'VIDEO' },
        },
      },
      link: {
        faviconSourceUrl:
          'https://www.google.com/s2/favicons?domain={domain}&sz=128',
        imgProps: (node: Parameters<PropertiesFromTextDirective>[0]) => {
          const props: ReturnType<PropertiesFromTextDirective> = {
            'aria-hidden': 'true',
          }
          if (node.attributes?.class?.includes('github'))
            props.src = 'https://github.githubassets.com/favicons/favicon.svg'
          return props
        },
      },
      image: {
        stripParagraph: false,
      },
    },
  ],
  // https://github.com/OliverSpeir/remark-imgattr
  remarkImgattr,
  // https://github.com/remarkjs/remark-math/tree/main/packages/remark-math
  remarkMath,
  remarkHasMath,
  remarkReadingTime,
  ...(getFeature(FEATURES.ogImage) ? [remarkGenerateOgImage] : []),
]

function elHasImage(el: Parameters<CreateProperties>[0]): boolean {
  let found = false
  visit(el, 'element', (childNode) => {
    if (childNode.tagName === 'img') {
      found = true
      return false
    }
  })
  return found
}

export const rehypePlugins: RehypePlugins = [
  // https://docs.astro.build/en/guides/markdown-content/#heading-ids-and-plugins
  rehypeHeadingIds,
  // https://github.com/remarkjs/remark-math/tree/main/packages/rehype-katex
  rehypeKatex,
  // https://github.com/lin-stephanie/rehype-callouts
  [
    rehypeCallouts,
    {
      theme: 'vitepress',
    },
  ],
  // https://github.com/rehypejs/rehype-external-links
  [
    rehypeExternalLinks,
    {
      rel: UI.externalLink.newTab ? 'noopener noreferrer' : [],
      content: (el: Parameters<CreateProperties>[0]) => {
        if (!UI.externalLink.newTab || !UI.externalLink.showNewTabIcon)
          return null
        if (elHasImage(el)) return null
        return { type: 'text', value: '' }
      },
      contentProperties: (el: Parameters<CreateProperties>[0]) => {
        if (!UI.externalLink.newTab || !UI.externalLink.showNewTabIcon)
          return null
        if (elHasImage(el)) return null
        return {
          'u-i-carbon-arrow-up-right': true,
          'className': ['new-tab-icon'],
          'aria-hidden': 'true',
        }
      },
      properties: (el: Parameters<CreateProperties>[0]) => {
        const props: ReturnType<CreateProperties> = {}
        const href = el.properties.href

        if (!href || typeof href !== 'string') return props

        if (UI.externalLink.newTab) {
          props.target = '_blank'
          props.ariaDescribedBy = ['new-tab-notice']
          if (
            UI.externalLink.cursorType.length > 0 &&
            UI.externalLink.cursorType !== 'pointer'
          ) {
            props.className = Array.isArray(el.properties.className)
              ? [...el.properties.className, 'external-link-cursor']
              : ['external-link-cursor']
          }
        }

        return props
      },
    },
  ],
  // https://github.com/rehypejs/rehype-autolink-headings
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
          // avoid `#` being indexed and show in search results
          'data-pagefind-ignore': '',
        }
      },
      content: {
        type: 'text',
        value: '#',
      },
    },
  ],
  // https://github.com/florentb/rehype-wrap-all
  [
    rehypeWrapAll,
    {
      selector: 'table',
      wrapper: 'div',
    },
  ],
]
