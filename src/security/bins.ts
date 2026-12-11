import fs from 'node:fs'
import path from 'node:path'

import {sanitizeForLog} from './text.js'

/**
 * Env overrides that choose which program runs (`SHOWTIME_AGENTIA_BIN`, `SHOWTIME_FFMPEG`, `SHOWTIME_SF_BIN`) or
 * where the Slack token is sent (`SLACK_API_URL`) exist for tests and rehearsals. They are honoured only under
 * `NODE_ENV=test` or after `--allow-custom-bins`; otherwise they are ignored with a warning (CWE-426).
 */
let explicitlyAllowed = false
const warned = new Set<string>()

export function allowCustomOverrides(on = true): void {
  explicitlyAllowed = on
}

export const customOverridesAllowed = () => explicitlyAllowed || process.env.NODE_ENV === 'test'

const warn = (key: string, line: string) => {
  if (process.env.NODE_ENV === 'test' || warned.has(key)) return
  warned.add(key)
  process.stderr.write(`Warning: ${line}\n`)
}

/** The override binary, if allowed and an absolute path to an existing regular file; otherwise undefined. */
export function overrideBin(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = env[name]
  if (!value) return undefined
  if (!customOverridesAllowed()) {
    warn(name, `${name} is set but ignored. Pass --allow-custom-bins to use it.`)
    return undefined
  }
  let ok: boolean
  try {
    ok = path.isAbsolute(value) && fs.statSync(value).isFile()
  } catch {
    ok = false
  }
  if (!ok) {
    warn(
      `${name}:bad`,
      `${name} must be an absolute path to an existing file; ignoring "${sanitizeForLog(value, 200)}".`,
    )
    return undefined
  }
  warn(`${name}:used`, `using ${name}=${sanitizeForLog(value, 200)} instead of the normal program.`)
  return value
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** `SLACK_API_URL`, if allowed and either https or plain http to a loopback address; otherwise undefined. */
export function overrideSlackApiUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = env.SLACK_API_URL
  if (!value) return undefined
  if (!customOverridesAllowed()) {
    warn(
      'SLACK_API_URL',
      'SLACK_API_URL is set but ignored, so the bot token only goes to Slack. Pass --allow-custom-bins to use it.',
    )
    return undefined
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    warn('SLACK_API_URL:bad', 'SLACK_API_URL is not a valid URL; ignoring it.')
    return undefined
  }
  if (url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.has(url.hostname))) {
    warn('SLACK_API_URL:used', `sending Slack calls (and the bot token) to ${url.origin} instead of Slack.`)
    return url.toString()
  }
  warn('SLACK_API_URL:bad', 'SLACK_API_URL must be https, or http to localhost; ignoring it.')
  return undefined
}
