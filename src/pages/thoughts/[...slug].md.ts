import { getMarkdownPages, renderMarkdownPage } from '~/utils/markdown-pages'

export const getStaticPaths = () => getMarkdownPages('thoughts')

export const GET = renderMarkdownPage
