import fs from 'node:fs'
import path from 'node:path'

import {parse as parseYaml, stringify} from 'yaml'

import {CONFIG_DIR} from '../config.js'
import {assertStoryName, safeJoin} from '../security/index.js'
import {type DemoScript, scriptSchema} from './schema.js'

/** Largest script.yaml read from disk. */
const MAX_SCRIPT_BYTES = 256 * 1024

/** `.showtime/shows/<story>`. The story name is validated and the path is confined to `.showtime/shows`. */
export const showDir = (root: string, storyName: string) =>
  safeJoin(path.join(root, CONFIG_DIR, 'shows'), assertStoryName(storyName))
export const scriptPath = (root: string, storyName: string) =>
  safeJoin(showDir(root, storyName), 'script.yaml')

const HEADER = `# Showtime demo script. Edit freely: the recorder and narrator read exactly this file.
# actions: navigate | click | type | verify | wait. Targets are visible labels, never selectors.
`

export function toYaml(script: DemoScript): string {
  return HEADER + stringify(script, {lineWidth: 100})
}

export function writeScript(root: string, script: DemoScript): string {
  const file = scriptPath(root, script.story.name)
  fs.mkdirSync(path.dirname(file), {recursive: true})
  fs.writeFileSync(file, toYaml(script))
  return file
}

export function readScript(root: string, storyName: string): DemoScript {
  const file = scriptPath(root, storyName)
  if (!fs.existsSync(file))
    throw new Error(`No script for ${storyName}. Run \`agentia showtime script ${storyName}\` first.`)
  if (fs.statSync(file).size > MAX_SCRIPT_BYTES)
    throw new Error(`${file} is larger than ${MAX_SCRIPT_BYTES} bytes.`)
  return scriptSchema.parse(parseYaml(fs.readFileSync(file, 'utf8')))
}
