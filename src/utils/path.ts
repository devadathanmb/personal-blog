import { base } from 'astro:config/server'

export function withBasePath(...paths: string[]): string {
  return [base, ...paths].join('/').replace(/\/+/g, '/')
}

export function ensureTrailingSlash(pathname: string): string {
  return pathname.endsWith('/') ? pathname : pathname + '/'
}

/** The address of a page on this site. */
export function resolvePath(pathname: string): string {
  return withBasePath(ensureTrailingSlash(pathname))
}

/** The page of a post. */
export function getPostPath(post: { collection: string; id: string }): string {
  return resolvePath(`/${post.collection}/${post.id}`)
}

/** Shared by a post's title in lists and on its page, so that it glides from one to the
 * other. */
export function postTitleTransitionName(collection: string, id: string) {
  return `post-title-${collection}-${id}`.replace(/[^a-zA-Z0-9_-]/g, '-')
}
