import fs from 'node:fs'
import path from 'node:path'

import {unzipSync} from 'fflate'

import {safeJoin, STEP_ID_RE} from '../security/index.js'

import type {Copado} from '../agentia/copado.js'
import {showDir} from '../script/files.js'
import type {DemoScript} from '../script/schema.js'
import {parseOutput, type RecordedStep} from './parse.js'
import {generateRobot} from './robot.js'

/** Limits for the Robotic Testing artifact archive (CWE-770). */
export const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024
export const MAX_OUTPUT_XML_BYTES = 50 * 1024 * 1024
export const MAX_SCREENSHOT_BYTES = 20 * 1024 * 1024

/**
 * Unpacks only `output.xml` and the screenshots the steps reference, each under its size cap. Entries are looked
 * up by name in memory and never written under their archive names.
 */
export function readArtifacts(
  archive: Uint8Array,
  wanted: (name: string) => boolean,
  limits = {archive: MAX_ARCHIVE_BYTES, outputXml: MAX_OUTPUT_XML_BYTES, screenshot: MAX_SCREENSHOT_BYTES},
): Record<string, Uint8Array> {
  if (archive.byteLength > limits.archive)
    throw new Error(`The artifact archive is larger than ${limits.archive} bytes.`)
  const tooBig: string[] = []
  const files = unzipSync(archive, {
    filter: (f) => {
      if (!wanted(f.name)) return false
      const cap = f.name === 'output.xml' ? limits.outputXml : limits.screenshot
      if (f.originalSize > cap) {
        tooBig.push(f.name)
        return false
      }
      return true
    },
  })
  if (tooBig.length) throw new Error(`Artifact entries over the size limit: ${tooBig.slice(0, 3).join(', ')}`)
  return files
}

export interface Recording {
  story: string
  buildId?: number
  steps: Array<RecordedStep & {frame?: string}>
  failed: string[]
}

export interface RecordOptions {
  root: string
  script: DemoScript
  copado: Copado
  crtProjectId: number
  crtJobId: number
  /** Returns a fresh one-time login link for the UAT org. Never logged or saved. */
  frontdoor: () => Promise<string>
}

/** Robot file for this story, before upload. Written so a human can read exactly what will run. */
export function writeRobotFile(root: string, script: DemoScript): string {
  const file = safeJoin(showDir(root, script.story.name), 'session.robot')
  fs.mkdirSync(path.dirname(file), {recursive: true})
  fs.writeFileSync(file, generateRobot(script))
  return file
}

/**
 * Upload, run, download, unpack. Frames land in `frames/NN-<step-id>.png`. The caller holds the org lock
 * (a CRT upload is a write, per the playground rules).
 */
export async function recordShow(o: RecordOptions): Promise<Recording> {
  const dir = showDir(o.root, o.script.story.name)
  const robot = writeRobotFile(o.root, o.script)
  const archive = safeJoin(dir, 'artifacts.zip')

  await o.copado.uploadRobot(o.crtProjectId, o.crtJobId, robot, 'showtime-session.robot')
  const buildId = await o.copado.runBuild(o.crtProjectId, o.crtJobId, archive, [
    `FRONTDOOR_URL:${await o.frontdoor()}`,
  ])
  if (!fs.existsSync(archive))
    throw new Error('The run finished without an artifact archive. Check the build in Robotic Testing.')

  if (fs.statSync(archive).size > MAX_ARCHIVE_BYTES)
    throw new Error(`The artifact archive is larger than ${MAX_ARCHIVE_BYTES / 1024 / 1024} MB.`)
  const bytes = new Uint8Array(fs.readFileSync(archive))
  const outputXml = readArtifacts(bytes, (n) => n === 'output.xml')['output.xml']
  if (!outputXml) throw new Error('output.xml is missing from the run artifacts.')
  // Step ids come from the run's log, which is not ours to trust: keep only the ids that are in the script.
  const expectedIds = new Set(o.script.steps.map((s) => s.id))
  const steps = parseOutput(Buffer.from(outputXml).toString('utf8')).filter(
    (s) => STEP_ID_RE.test(s.id) && expectedIds.has(s.id),
  )
  const shots = new Set(steps.map((s) => s.screenshot).filter((s): s is string => Boolean(s)))
  const files = readArtifacts(bytes, (n) => shots.has(n))

  const framesDir = safeJoin(dir, 'frames')
  fs.rmSync(framesDir, {recursive: true, force: true})
  fs.mkdirSync(framesDir, {recursive: true})
  const recorded: Recording['steps'] = steps.map((s, i) => {
    const shot = s.screenshot ? files[s.screenshot] : undefined
    if (!shot) return {...s}
    const frame = `${String(i + 1).padStart(2, '0')}-${s.id}.png`
    fs.writeFileSync(safeJoin(framesDir, frame), shot)
    return {...s, frame: path.join('frames', frame)}
  })
  const expected = o.script.steps.map((s) => s.id)
  const failed = expected.filter((id) => {
    const r = recorded.find((s) => s.id === id)
    return !r || !r.ok || !r.frame
  })
  const recording: Recording = {story: o.script.story.name, buildId, steps: recorded, failed}
  fs.writeFileSync(safeJoin(dir, 'recording.json'), `${JSON.stringify(recording, null, 2)}\n`)
  return recording
}
