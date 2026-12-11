import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {sanitizeForLog} from './security/index.js'

/** Shared playground lock (PLAYGROUND_RULES.md): one line, `<project>: <action> started <ISO time>`. */
export const lockFile = (env: NodeJS.ProcessEnv = process.env) =>
  env.SHOWTIME_LOCK_FILE ?? path.join(os.homedir(), 'hackathon', '.org-busy')

/** First 1 KB of the lock file, without following a symlink planted in its place. */
function readLockLine(file: string): string {
  try {
    if (fs.lstatSync(file).isSymbolicLink()) return '(the lock is a symlink; not read)'
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
    try {
      const buf = Buffer.alloc(1024)
      return buf.subarray(0, fs.readSync(fd, buf, 0, buf.length, 0)).toString('utf8')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return '(unreadable)'
  }
}

export class LockBusyError extends Error {
  override readonly name = 'LockBusyError'
  constructor(readonly contents: string) {
    super(
      `The shared Copado lock is held: "${sanitizeForLog(contents.trim(), 200)}". Ask the user before continuing; do not delete it.`,
    )
  }
}

/**
 * Runs `fn` while holding the lock and always releases it, including on failure.
 * Refuses to start when someone else holds it: the caller must ask the user (rules, "The shared lock").
 */
export async function withOrgLock<T>(
  action: string,
  fn: () => Promise<T>,
  env: NodeJS.ProcessEnv = process.env,
  now: () => Date = () => new Date(),
): Promise<T> {
  const file = lockFile(env)
  const line = `showtime: ${action} started ${now().toISOString()}\n`
  try {
    fs.writeFileSync(file, line, {flag: 'wx'})
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new LockBusyError(readLockLine(file))
    throw e
  }
  try {
    return await fn()
  } finally {
    fs.rmSync(file, {force: true})
  }
}
