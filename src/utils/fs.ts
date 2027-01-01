import { join } from 'node:path'
import { existsSync } from 'node:fs'

export function checkFileExistsInDir(path: string, filename: string): boolean {
  return existsSync(join(process.cwd(), path, filename))
}
