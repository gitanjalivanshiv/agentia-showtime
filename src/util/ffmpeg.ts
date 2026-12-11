import fs from 'node:fs'
import path from 'node:path'

import {execa} from 'execa'

import {overrideBin} from '../security/index.js'

export interface FfmpegInfo {
  path: string
  source: 'SHOWTIME_FFMPEG' | 'config' | 'PATH'
  version: string
}

/** How to install ffmpeg, shown by `doctor` and in errors. Showtime does not bundle ffmpeg (docs/decisions.md D1). */
export const FFMPEG_INSTALL_HINT =
  'Install ffmpeg (macOS: `brew install ffmpeg`; Debian/Ubuntu: `sudo apt-get install ffmpeg`; Windows: `winget install ffmpeg`), or set "ffmpegPath" in .showtime/config.json to the absolute path of an ffmpeg binary.'

async function versionOf(bin: string): Promise<string | undefined> {
  const r = await execa(bin, ['-version'], {reject: false, timeout: 15_000, maxBuffer: 1024 * 1024})
  if (r.failed || typeof r.stdout !== 'string') return undefined
  return /ffmpeg version (\S+)/.exec(r.stdout)?.[1]
}

/** An explicit binary must be an absolute path to an existing regular file. */
function usableFile(p: string): boolean {
  if (!path.isAbsolute(p)) return false
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

/**
 * Resolution order (docs/decisions.md D1): `SHOWTIME_FFMPEG` env override, the config's `ffmpegPath`, then the
 * system `ffmpeg` on PATH. Showtime never downloads or bundles ffmpeg.
 */
export async function resolveFfmpeg(
  o: {env?: NodeJS.ProcessEnv; configured?: string} = {},
): Promise<FfmpegInfo | undefined> {
  const env = o.env ?? process.env
  const candidates: Array<Omit<FfmpegInfo, 'version'>> = []
  const override = overrideBin('SHOWTIME_FFMPEG', env)
  if (override) candidates.push({path: override, source: 'SHOWTIME_FFMPEG'})
  if (o.configured && usableFile(o.configured)) candidates.push({path: o.configured, source: 'config'})
  candidates.push({path: 'ffmpeg', source: 'PATH'})
  for (const c of candidates) {
    const version = await versionOf(c.path)
    if (version) return {...c, version}
  }
  return undefined
}
