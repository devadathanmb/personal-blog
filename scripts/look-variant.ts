/** Runs in the browser before the site's scripts. */
export function applyVariant(css: string) {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  // Give each selector more specificity without overriding animations. Only
  // top-level commas separate selectors; pseudo-elements must stay last.
  function strengthen(list: string) {
    let depth = 0,
      quote = '',
      start = 0,
      pseudo = -1
    const selectors: string[] = []
    for (let i = 0; i <= list.length; i++) {
      const c = list[i]
      if (c === '\\') i++
      else if (quote) {
        if (c === quote) quote = ''
      } else if (c === '"' || c === "'") quote = c
      else if (c === '(' || c === '[') depth++
      else if (c === ')' || c === ']') depth--
      else if (depth === 0 && c === ':' && list[i + 1] === ':' && pseudo < 0)
        pseudo = i
      else if (depth === 0 && (c === ',' || i === list.length)) {
        const at = pseudo < 0 ? i : pseudo
        selectors.push(`${list.slice(start, at)}:not(#a#b)${list.slice(at, i)}`)
        start = i + 1
        pseudo = -1
      }
    }
    return selectors.join(',')
  }
  const variants: CSSStyleRule[] = []
  const win = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        variants.push(rule)
        rule.selectorText = strengthen(rule.selectorText)
        for (const name of [...rule.style])
          if (name.startsWith('--'))
            rule.style.setProperty(
              name,
              rule.style.getPropertyValue(name),
              'important'
            )
      } else if ('cssRules' in rule && !(rule instanceof CSSKeyframesRule))
        win(rule.cssRules as CSSRuleList)
    }
  }
  win(sheet.cssRules)
  document.adoptedStyleSheets.push(sheet)
  document.addEventListener('DOMContentLoaded', () => {
    for (const element of document.querySelectorAll<HTMLElement>('[style]')) {
      for (const rule of variants) {
        if (!element.matches(rule.selectorText)) continue
        for (const name of rule.style) {
          if (!element.style.getPropertyValue(name)) continue
          rule.style.setProperty(
            name,
            rule.style.getPropertyValue(name),
            'important'
          )
        }
      }
    }
  })
}
