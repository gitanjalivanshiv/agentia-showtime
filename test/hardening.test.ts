import fs from 'node:fs'
import path from 'node:path'

import {describe, expect, it} from 'vitest'

import {unwrap} from '../src/agentia/client.js'
import {cleanForTerminal} from '../src/base-command.js'
import {escapeHtml} from '../src/security/index.js'
import {esc as escHtmlTemplate} from '../src/edit/templates.js'

const srcFiles = (dir: string): string[] =>
  fs
    .readdirSync(dir, {withFileTypes: true})
    .flatMap((e) => (e.isDirectory() ? srcFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    .filter((f) => f.endsWith('.ts'))

describe('process spawning (CWE-78)', () => {
  it('never uses a shell or a string command', () => {
    for (const f of srcFiles(path.join(import.meta.dirname, '..', 'src'))) {
      const code = fs.readFileSync(f, 'utf8')
      expect(code, f).not.toMatch(/shell:\s*true/)
      expect(code, f).not.toMatch(/\bexecaCommand|\bexecSync\(|child_process/)
    }
  })
})

describe('terminal output (CWE-117)', () => {
  it('keeps line breaks, strips ANSI and control characters, masks tokens', () => {
    expect(cleanForTerminal('a\u001b[2Jb\nc\u0007d xoxb-1234567890-abc')).toBe('ab\ncd xoxb-***')
  })

  it('masks secrets echoed in agentia error text', () => {
    expect(() =>
      unwrap({error: {message: 'bad token xoxp-123456789-abc\nFAKE LINE', name: 'E'}}, 1, ['auth', 'get']),
    ).toThrow(/^bad token xoxp-\*\*\* FAKE LINE$/)
  })
})

describe('HTML frame templates (CWE-116)', () => {
  it('use the shared escaper', () => {
    const evil = `<script>alert('x')</script>"&`
    expect(escHtmlTemplate(evil)).toBe(escapeHtml(evil))
    expect(escHtmlTemplate(evil)).not.toMatch(/[<>"']/)
  })
})
