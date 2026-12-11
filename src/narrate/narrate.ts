import fs from 'node:fs'
import path from 'node:path'

import type {DemoScript} from '../script/schema.js'
import {hasControlChars, safeJoin, STEP_ID_RE} from '../security/index.js'
import {audioSeconds, type Tts} from './tts.js'

export interface Clip {
  /** `title`, a step id, or `end`. */
  id: string
  text: string
  file: string
  seconds: number
}

/** Fixed lines for the title and end cards. Warm and short, like the step narration. */
export function introLine(script: DemoScript): string {
  return `Here's what's new: ${script.feature}. Take a look, and tell us what you think.`
}
export const OUTRO_LINE = "That's it. Approve in Slack if it looks right, or ask for changes."

export interface NarrateOptions {
  dir: string
  tts: Tts
  /** ffmpeg binary used to read clip durations (default: `ffmpeg` on PATH). */
  ffmpeg?: string
  /** Duration probe; injectable for tests. */
  seconds?: (file: string) => Promise<number>
}

/** One audio clip per card. Existing clips for identical text are reused so re-renders are cheap and stable. */
export async function narrate(script: DemoScript, o: NarrateOptions): Promise<Clip[]> {
  // The folder is built by the caller with safeJoin; it must still be an absolute, plain path.
  if (!path.isAbsolute(o.dir) || hasControlChars(o.dir) || o.dir.split(/[\\/]/).includes('..'))
    throw new Error('The narration folder must be an absolute path without ".." or control characters.')
  const dir = path.resolve(o.dir)
  fs.mkdirSync(dir, {recursive: true})
  const lines = [
    {id: 'title', text: introLine(script)},
    ...script.steps.map((s) => ({id: s.id, text: s.narration})),
    {id: 'end', text: OUTRO_LINE},
  ]
  const probe = o.seconds ?? ((f: string) => audioSeconds(f, o.ffmpeg ?? 'ffmpeg'))
  const clips: Clip[] = []
  for (const [i, line] of lines.entries()) {
    if (!STEP_ID_RE.test(line.id)) throw new Error(`Invalid step id for narration: ${line.id.slice(0, 40)}`)
    const file = safeJoin(dir, `${String(i).padStart(2, '0')}-${line.id}.aiff`)
    const memo = `${file}.txt`
    const cached =
      fs.existsSync(file) &&
      fs.existsSync(memo) &&
      fs.readFileSync(memo, 'utf8') === `${o.tts.name}\n${line.text}`
    if (!cached) {
      await o.tts.synth(line.text, file)
      fs.writeFileSync(memo, `${o.tts.name}\n${line.text}`)
    }
    clips.push({...line, file, seconds: await probe(file)})
  }
  return clips
}
