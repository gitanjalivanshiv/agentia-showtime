import {Args, Command, Flags} from '@oclif/core'

import {allowCustomOverrides, assertStoryName, redactSecrets, sanitizeForLog} from './security/index.js'

/** Keeps line breaks but strips ANSI escapes and other control characters from each line, and masks secrets. */
export const cleanForTerminal = (text: string) =>
  redactSecrets(
    text
      .split('\n')
      .map((line) => sanitizeForLog(line, 20_000))
      .join('\n'),
  )

const parseStory = async (value: string) => assertStoryName(value)

/** The story argument shared by the commands: a Copado story name or record ID, never something flag-like. */
export const storyArg = (description = 'Story name (US-0000036)') =>
  Args.string({description, required: true, parse: parseStory})

/** Same as `storyArg`, but optional. */
export const optionalStoryArg = (description: string) =>
  Args.string({description, required: false, parse: parseStory})

/** `--json` on every command (brief §6). Every line printed goes through `cleanForTerminal` (CWE-117). */
export abstract class ShowtimeCommand extends Command {
  static override enableJsonFlag = true
  static override baseFlags = {
    'allow-custom-bins': Flags.boolean({
      description:
        'Honour SHOWTIME_AGENTIA_BIN, SHOWTIME_FFMPEG, SHOWTIME_SF_BIN and SLACK_API_URL (stand-ins for tests and rehearsals). Off by default.',
      helpGroup: 'GLOBAL',
    }),
  }

  public override async init(): Promise<void> {
    await super.init()
    if (this.argv.includes('--allow-custom-bins')) allowCustomOverrides()
  }

  public override log(message = '', ...args: unknown[]): void {
    super.log(cleanForTerminal(String(message)), ...args)
  }

  public override logToStderr(message = '', ...args: unknown[]): void {
    super.logToStderr(cleanForTerminal(String(message)), ...args)
  }

  protected override async catch(err: Error & {exitCode?: number}): Promise<unknown> {
    if (typeof err.message === 'string') err.message = cleanForTerminal(err.message)
    return super.catch(err)
  }
}
