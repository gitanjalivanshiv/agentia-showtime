import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {
  allowCustomOverrides,
  assertStoryName,
  escapeHtml,
  escapeMarkdown,
  escapeSlackMrkdwn,
  hasSymlinkBetween,
  isStoryName,
  maskSecret,
  overrideBin,
  overrideSlackApiUrl,
  PathEscapeError,
  redactSecrets,
  safeJoin,
  sanitizeForLog,
} from '../src/security/index.js'

let root: string
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'showtime-sec-')))
})
afterEach(() => fs.rmSync(root, {recursive: true, force: true}))

describe('safeJoin', () => {
  it('joins plain names inside the root', () => {
    expect(safeJoin(root, 'shows', 'US-0000036')).toBe(path.join(root, 'shows', 'US-0000036'))
  })

  it.each([
    ['../../etc/passwd'],
    ['a/../../b'],
    ['..'],
    ['/etc/passwd'],
    ['C:\\Windows'],
    ['a\0b'],
    [''],
    ['..\\..\\x'],
  ])('rejects %j', (part) => {
    expect(() => safeJoin(root, part)).toThrow(PathEscapeError)
  })

  it('keeps %2e%2e literal (no URL decoding), so it stays inside', () => {
    expect(safeJoin(root, '%2e%2e')).toBe(path.join(root, '%2e%2e'))
  })

  it('rejects a symlink that escapes the root', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'showtime-out-'))
    try {
      fs.symlinkSync(outside, path.join(root, 'link'))
      expect(() => safeJoin(root, 'link', 'x.txt')).toThrow(/symlink/)
      expect(hasSymlinkBetween(root, path.join(root, 'link', 'x.txt'))).toBe(true)
    } finally {
      fs.rmSync(outside, {recursive: true, force: true})
    }
  })
})

describe('story names', () => {
  it.each(['US-0000036', 'a0X5g00000AbCdE', 'US_1'])('accepts %s', (s) => expect(isStoryName(s)).toBe(true))
  it.each(['-p', '--help', '../x', 'US 1', 'US/1', '', 'a'.repeat(81), 'US-1\n', 'US-1;rm'])(
    'rejects %j',
    (s) => {
      expect(isStoryName(s)).toBe(false)
      expect(() => assertStoryName(s)).toThrow(/Story must be/)
    },
  )
})

describe('sanitizeForLog', () => {
  it('removes CR/LF, ANSI escapes, control and bidi characters', () => {
    const evil = 'ok\r\nFAKE: approved\u001b[31mred\u001b[0m\u0007\u202etxt.exe'
    const out = sanitizeForLog(evil)
    for (const ch of ['\r', '\n', '\u001b', '\u0007', '\u202e']) expect(out).not.toContain(ch)
    expect(out).toBe('ok FAKE: approvedredtxt.exe')
  })

  it('truncates long values', () => {
    expect(sanitizeForLog('x'.repeat(1000), 10)).toHaveLength(10)
  })
})

describe('redactSecrets', () => {
  it('masks Slack, GitHub and bearer tokens and secret parameters', () => {
    const out = redactSecrets(
      'bot xoxb-1234567890-abcdef app xapp-1-A0-xyzxyz Authorization: Bearer abc.def.ghi https://x/?token=s3cr3t&a=1 {"password":"hunter2"}',
    )
    expect(out).not.toMatch(/1234567890|xyzxyz|abc\.def|s3cr3t|hunter2/)
    expect(out).toContain('xoxb-***')
    expect(out).toContain('a=1')
  })

  it('never returns a short secret as is', () => {
    expect(maskSecret('abc')).toBe('***')
    expect(maskSecret('1234567')).toBe('***')
    expect(maskSecret('xoxb-123456789')).toBe('xoxb-***')
  })
})

describe('escapers', () => {
  it('escapes HTML', () => {
    expect(escapeHtml(`<img src=x onerror="alert('1')">&`)).toBe(
      '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;',
    )
  })

  it('escapes Slack mrkdwn so mentions and links do not render', () => {
    expect(escapeSlackMrkdwn('<!channel> <https://evil|Approve> & co')).toBe(
      '&lt;!channel&gt; &lt;https://evil|Approve&gt; &amp; co',
    )
  })

  it('escapes Markdown and keeps it on one line', () => {
    expect(escapeMarkdown('# [x](http://e) *b*\nnext')).toBe('\\# \\[x\\]\\(http://e\\) \\*b\\* next')
  })
})

describe('binary and URL overrides (CWE-426)', () => {
  const savedNodeEnv = process.env.NODE_ENV
  afterEach(() => {
    process.env.NODE_ENV = savedNodeEnv
    allowCustomOverrides(false)
  })

  it('ignores overrides outside tests unless explicitly allowed', () => {
    const bin = path.join(root, 'fake-agentia')
    fs.writeFileSync(bin, '#!/bin/sh\n')
    process.env.NODE_ENV = 'production'
    expect(overrideBin('SHOWTIME_AGENTIA_BIN', {SHOWTIME_AGENTIA_BIN: bin})).toBeUndefined()
    expect(overrideSlackApiUrl({SLACK_API_URL: 'https://example.test/api/'})).toBeUndefined()
    allowCustomOverrides()
    expect(overrideBin('SHOWTIME_AGENTIA_BIN', {SHOWTIME_AGENTIA_BIN: bin})).toBe(bin)
  })

  it('requires an absolute path to an existing regular file', () => {
    expect(overrideBin('X_BIN', {X_BIN: 'relative/agentia'})).toBeUndefined()
    expect(overrideBin('X_BIN', {X_BIN: path.join(root, 'missing')})).toBeUndefined()
    expect(overrideBin('X_BIN', {X_BIN: root})).toBeUndefined()
  })

  it('only sends the Slack token to https or a loopback http URL', () => {
    expect(overrideSlackApiUrl({SLACK_API_URL: 'http://evil.example/api/'})).toBeUndefined()
    expect(overrideSlackApiUrl({SLACK_API_URL: 'http://127.0.0.1:3999/api/'})).toBe(
      'http://127.0.0.1:3999/api/',
    )
    expect(overrideSlackApiUrl({SLACK_API_URL: 'https://slack.example/api/'})).toBe(
      'https://slack.example/api/',
    )
  })
})
