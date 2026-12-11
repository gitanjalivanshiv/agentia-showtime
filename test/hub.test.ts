import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

type Handler = (a: {ack: () => Promise<void>; body: unknown}) => Promise<unknown>
const handlers = new Map<string, Handler>()
const ephemeral = vi.fn(async () => ({}))

vi.mock('@slack/bolt', () => {
  class App {
    client = {chat: {postEphemeral: ephemeral}, auth: {test: async () => ({})}, views: {open: vi.fn()}}
    action(id: string, fn: Handler) {
      handlers.set(id, fn)
    }
    view(id: string, fn: Handler) {
      handlers.set(`view:${id}`, fn)
    }
    async start() {}
    async stop() {}
  }
  return {default: {App, LogLevel: {WARN: 'warn'}}}
})

const {startHub} = await import('../src/review/hub.js')
const {ACTIONS, MODAL_ID} = await import('../src/review/payloads.js')

describe('Review Hub authorization (CWE-862)', () => {
  let root: string
  const copado = {writeDecision: vi.fn()} as never
  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'showtime-hub-'))
    handlers.clear()
    ephemeral.mockClear()
    await startHub({
      root,
      config: {slack: {ownersChannel: '#uat', releaseChannel: '#rel', approverIds: ['U0APPROVER']}} as never,
      copado,
      botToken: 'x',
      appToken: 'y',
      log: () => {},
    })
  })
  afterEach(() => fs.rmSync(root, {recursive: true, force: true}))

  it('refuses an Approve click from someone who is not an approver, before any decision logic runs', async () => {
    const ack = vi.fn(async () => {})
    await handlers.get(ACTIONS.approve)!({
      ack,
      body: {user: {id: 'U0STRANGER'}, channel: {id: 'C1'}, actions: [{value: 'US-1'}]},
    })
    expect(ack).toHaveBeenCalled()
    expect(ephemeral).toHaveBeenCalledWith(
      expect.objectContaining({user: 'U0STRANGER', text: expect.stringMatching(/approvers/)}),
    )
    expect(fs.existsSync(path.join(root, '.showtime'))).toBe(false)
  })

  it('refuses a submitted changes form from someone who is not an approver', async () => {
    await handlers.get(`view:${MODAL_ID}`)!({
      ack: async () => {},
      body: {
        user: {id: 'U0STRANGER'},
        view: {private_metadata: 'US-1', state: {values: {comment_block: {comment: {value: 'x'}}}}},
      },
    })
    expect(fs.existsSync(path.join(root, '.showtime'))).toBe(false)
  })
})
