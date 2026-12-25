import { visit } from 'unist-util-visit'

import type { RemarkPlugin } from '@astrojs/markdown-remark'

/**
 * Turns the ":45" in "12:45" back into text. `remark-directive` takes it for a
 * directive named "45", which came out as a `<45>` element. Goes right after it.
 */
const remarkKeepTimes: RemarkPlugin = () => {
  return (tree) => {
    visit(tree, 'textDirective', (node, index, parent) => {
      if (!parent || index === undefined || !/^\d/.test(node.name)) return
      parent.children[index] = { type: 'text', value: `:${node.name}` }
    })
  }
}

export default remarkKeepTimes
