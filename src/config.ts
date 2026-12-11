import fs from 'node:fs'
import path from 'node:path'
import {z} from 'zod'

import {SF_ALIAS_RE, SLACK_CHANNEL_RE, SLACK_USER_RE, VOICE_RE} from './security/ids.js'

/** `.showtime/config.json`. Git-ignored: it holds environment names and a CRT project ID. */
export const configSchema = z.object({
  /** Environment whose arrival of a story starts a show. */
  uatEnvironment: z.string().min(1).max(80),
  /** Environment the story is developed in (informational; Showtime never writes there). */
  devEnvironment: z.string().min(1).max(80),
  crtProjectId: z.number().int().positive(),
  /** CRT job that hosts the generated robot suite ("Showtime Recorder"). */
  crtJobId: z.number().int().positive().optional(),
  /** Salesforce CLI alias of the UAT org. Recording logs in with a one-time link from `sf org open`. */
  sfAlias: z
    .string()
    .regex(SF_ALIAS_RE, 'a Salesforce CLI alias (letters, digits, . _ - @ +)')
    .default('showtime-uat'),
  slack: z.object({
    ownersChannel: z.string().regex(SLACK_CHANNEL_RE, 'a Slack channel such as #uat-reviews or a channel ID'),
    releaseChannel: z.string().regex(SLACK_CHANNEL_RE, 'a Slack channel such as #release or a channel ID'),
    /** Slack member IDs allowed to approve or request changes. Nobody else can decide (CWE-306). */
    approverIds: z
      .array(z.string().regex(SLACK_USER_RE, 'a Slack member ID such as U0123ABCD'))
      .max(50)
      .optional(),
    /** Explicit opt-out: anyone in the channel may decide. Off unless set to true. */
    allowAnyApprover: z.boolean().optional(),
  }),
  /** Default hint for the AI scriptwriter: exact record names and field labels to use in the demo. */
  scriptHint: z.string().optional(),
  /** Org URL for the "Open in UAT" button, e.g. https://example.my.salesforce.com. Optional. */
  uatUrl: z
    .string()
    .url()
    .refine((u) => u.startsWith('https://'), 'uatUrl must be an https URL')
    .optional(),
  voice: z.object({
    name: z.string().regex(VOICE_RE, 'a macOS voice name such as Samantha'),
    rate: z.number().int().min(80).max(400),
  }),
  storyPrefix: z.string().min(1).max(80).default('Showtime Demo –'),
  /** Absolute path to an ffmpeg binary. Optional: without it, `ffmpeg` is taken from PATH. */
  ffmpegPath: z
    .string()
    .refine((p) => path.isAbsolute(p), 'ffmpegPath must be an absolute path')
    .optional(),
})
export type ShowtimeConfig = z.infer<typeof configSchema>

/** Who may approve: the named approvers, or anyone only after the explicit `allowAnyApprover` opt-out. */
export const mayDecide = (slack: ShowtimeConfig['slack'], userId: string) =>
  slack.allowAnyApprover === true || (slack.approverIds ?? []).includes(userId)

/** True when the Review Hub has someone who may decide. */
export const hasApprovers = (slack: ShowtimeConfig['slack']) =>
  slack.allowAnyApprover === true || (slack.approverIds?.length ?? 0) > 0

export const CONFIG_DIR = '.showtime'
export const ROOT_POINTER = '.showtime-root'
export const configPath = (root: string) => path.join(root, CONFIG_DIR, 'config.json')

export const DEFAULT_CONFIG: Omit<ShowtimeConfig, 'crtProjectId' | 'crtJobId'> = {
  sfAlias: 'showtime-uat',
  uatEnvironment: 'UAT-SFP',
  devEnvironment: 'INT-SFP',
  slack: {ownersChannel: '#uat-reviews', releaseChannel: '#release'},
  voice: {name: 'Samantha', rate: 165},
  storyPrefix: 'Showtime Demo –',
}

export type LoadedConfig =
  {ok: true; config: ShowtimeConfig} | {ok: false; reason: 'missing' | 'invalid'; message: string}

export function loadConfig(root: string): LoadedConfig {
  const file = configPath(root)
  if (!fs.existsSync(file)) return {ok: false, reason: 'missing', message: `${file} not found`}
  try {
    return {ok: true, config: configSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')))}
  } catch (e) {
    return {ok: false, reason: 'invalid', message: e instanceof Error ? e.message : String(e)}
  }
}

export function saveConfig(root: string, config: ShowtimeConfig): string {
  const file = configPath(root)
  fs.mkdirSync(path.dirname(file), {recursive: true})
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`)
  return file
}

/**
 * Where Showtime's state lives. `SHOWTIME_ROOT` wins (so an agent working in another repo can still reach the
 * shows and feedback), then the nearest parent folder holding `.showtime/config.json`, then the current folder.
 */
export function projectRoot(cwd: string = process.cwd(), env: NodeJS.ProcessEnv = process.env): string {
  if (env.SHOWTIME_ROOT) return path.resolve(env.SHOWTIME_ROOT)
  let dir = path.resolve(cwd)
  for (;;) {
    if (fs.existsSync(configPath(dir))) return dir
    // `install-skill` leaves this pointer in a developer's repo so the CLI finds Showtime's state from there.
    const pointer = path.join(dir, ROOT_POINTER)
    if (fs.existsSync(pointer)) {
      const target = fs.readFileSync(pointer, 'utf8').trim()
      if (target && path.isAbsolute(target) && !target.includes('\0') && fs.existsSync(configPath(target)))
        return target
    }
    const parent = path.dirname(dir)
    if (parent === dir) return path.resolve(cwd)
    dir = parent
  }
}
