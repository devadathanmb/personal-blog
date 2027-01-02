import { globSync } from 'node:fs'

/** The routes Astro actually published, including its standalone error page. */
export function pagesOf(site: string) {
  return globSync(['**/index.html', '404.html'], { cwd: site })
    .map((file) => `/${file.replace(/index\.html$/, '')}`)
    .sort()
}

export function planChecks(current: string[], earlier: string[]) {
  return {
    visits: current.map((path) => ({ path, compare: earlier.includes(path) })),
    removed: earlier.filter((path) => !current.includes(path)),
  }
}
