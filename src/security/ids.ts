/** Allowlists for identifiers that end up in paths, process arguments or Slack payloads. */

/** Copado story names (`US-0000036`) and record IDs (15/18 characters). Never a leading `-`. */
export const STORY_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
/** Demo script step ids: lowercase slug. */
export const STEP_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/
/** Slack member IDs (`U…`, `W…`). */
export const SLACK_USER_RE = /^[UW][A-Z0-9]{2,30}$/
/** Slack channel: `#name` or a channel ID. */
export const SLACK_CHANNEL_RE = /^(#?[a-z0-9][a-z0-9._-]{0,79}|[CGD][A-Z0-9]{8,30})$/
/** Salesforce CLI alias / username passed to `sf -o`. */
export const SF_ALIAS_RE = /^[A-Za-z0-9][A-Za-z0-9_.@+-]{0,79}$/
/** macOS `say` voice names, e.g. `Samantha` or `Eddy (English (US))`. */
export const VOICE_RE = /^[A-Za-z][A-Za-z0-9 ()._'-]{0,63}$/

export class InvalidIdentifierError extends Error {
  override readonly name = 'InvalidIdentifierError'
}

export const isStoryName = (v: unknown): v is string => typeof v === 'string' && STORY_RE.test(v)

/** Returns the story name or throws. Use before a value becomes part of a path or an `agentia` argument. */
export function assertStoryName(v: unknown): string {
  if (!isStoryName(v))
    throw new InvalidIdentifierError(
      'Story must be a Copado story name or record ID such as US-0000036 (letters, digits, - and _; no leading -).',
    )
  return v
}
