import { visit } from 'unist-util-visit'

import type { RemarkPlugin } from '@astrojs/markdown-remark'

/**
 * Flags documents that contain `remark-math` nodes, so the KaTeX stylesheet
 * is only linked on pages that actually render math.
 */
const remarkHasMath: RemarkPlugin = () => {
  return (tree, file) => {
    const frontmatter = file.data.astro?.frontmatter
    if (!frontmatter) return

    let hasMath = false
    visit(tree, ['math', 'inlineMath'], () => {
      hasMath = true
      return false
    })
    frontmatter.hasMath = hasMath
  }
}

export default remarkHasMath
