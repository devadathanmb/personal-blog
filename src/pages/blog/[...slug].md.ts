import { getMarkdownPages, renderMarkdownPage } from '~/utils/markdown-pages'

export const getStaticPaths = () => getMarkdownPages('blog')

export const GET = renderMarkdownPage
