import { defineConfig } from 'astro/config'
import sitemap from '@astrojs/sitemap'
import unocss from 'unocss/astro'
import astroExpressiveCode from 'astro-expressive-code'
import mdx from '@astrojs/mdx'
import { unified } from '@astrojs/markdown-remark'
import { remarkPlugins, rehypePlugins } from './plugins'
import { SITE } from './src/config'

export default defineConfig({
  site: SITE.website,
  base: SITE.base,

  build: {
    inlineStylesheets: 'never',
  },

  integrations: [
    sitemap({
      filter: (page) => !page.includes('/404'),
    }),
    unocss(),
    astroExpressiveCode(),
    mdx(),
  ],

  markdown: {
    syntaxHighlight: false,
    processor: unified({ remarkPlugins, rehypePlugins }),
  },

  image: {
    layout: 'constrained',
    responsiveStyles: true,
  },

  vite: {
    server: {
      // The Worker, with `pnpm dev:worker`.
      proxy: { '/api': 'http://127.0.0.1:8787' },
      headers: {
        // Giscus loads its theme from here.
        'Access-Control-Allow-Origin': 'https://giscus.app',
      },
    },
    build: { chunkSizeWarningLimit: 1200 },
  },

  experimental: {
    contentIntellisense: true,
    chromeDevtoolsWorkspace: true,
  },
})
