// pnpm build: the site into dist/, with its search index.
//
// Two builds of one checkout take each other's files away, and both still report
// success. So they take turns, whoever starts them: a test, a look or a person.
import { execFileSync } from 'node:child_process'
import { globSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** Waits for the build that is running, if any. Returns what ends the turn, which
    also ends with the process, however it ends: the lock is the system's own. */
export function takeTurn() {
  mkdirSync('node_modules/.astro', { recursive: true })
  const turn = new DatabaseSync('node_modules/.astro/turns.db', {
    timeout: 5 * 60_000,
  })
  turn.exec('BEGIN EXCLUSIVE')
  return () => turn.close()
}

/**
 * @param {string} outDir
 * @param {import('node:child_process').ExecFileSyncOptions} [options]
 */
export function build(outDir, options = { stdio: 'inherit' }) {
  const cwd = String(options.cwd ?? '.')
  const run = (/** @type {string} */ command, /** @type {string[]} */ args) =>
    execFileSync(resolve(cwd, 'node_modules/.bin', command), args, options)
  // Posts are cached as they were rendered, and a changed Markdown plugin doesn't
  // count as a change. Rendering them all again takes a tenth of a second.
  run('astro', ['build', '--outDir', outDir, '--force'])
  run('pagefind', [
    ...['--site', outDir, '--exclude-selectors', 'pre'],
    ...['--include-characters', '<>'],
  ])
  // Its own search box, which this site doesn't use.
  for (const path of globSync(`${outDir}/pagefind/*ui*`)) rmSync(path)
}

if (process.argv[1] === import.meta.filename) {
  const endTurn = takeTurn()
  try {
    build('dist')
  } catch (error) {
    // It has said itself what is wrong.
    process.exitCode = /** @type {{ status?: number }} */ (error).status ?? 1
  } finally {
    endTurn()
  }
}
