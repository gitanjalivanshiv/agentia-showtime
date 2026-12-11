import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {describe, expect, it} from 'vitest'

import {configSchema, DEFAULT_CONFIG} from '../src/config.js'
import {resolveFfmpeg} from '../src/util/ffmpeg.js'

const base = {...DEFAULT_CONFIG, crtProjectId: 1}

describe('ffmpeg resolution (no bundled ffmpeg)', () => {
  it('accepts only an absolute ffmpegPath in the config', () => {
    expect(configSchema.safeParse({...base, ffmpegPath: '/usr/local/bin/ffmpeg'}).success).toBe(true)
    expect(configSchema.safeParse({...base, ffmpegPath: 'bin/ffmpeg'}).success).toBe(false)
    expect(configSchema.safeParse({...base, ffmpegPath: '../ffmpeg'}).success).toBe(false)
  })

  it('ignores a configured path that is not an existing file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showtime-ff-'))
    try {
      // A folder and a missing file are both skipped; with an empty PATH nothing else is found.
      const savedPath = process.env.PATH
      process.env.PATH = ''
      try {
        expect(await resolveFfmpeg({env: {}, configured: dir})).toBeUndefined()
        expect(await resolveFfmpeg({env: {}, configured: path.join(dir, 'missing')})).toBeUndefined()
      } finally {
        process.env.PATH = savedPath
      }
    } finally {
      fs.rmSync(dir, {recursive: true, force: true})
    }
  })

  it('does not depend on the GPL ffmpeg-static package', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    expect(Object.keys({...pkg.dependencies, ...pkg.devDependencies})).not.toContain('ffmpeg-static')
  })
})
