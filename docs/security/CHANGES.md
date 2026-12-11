# Security changes for the Copado DevOps Exchange review

This is the response to the Armis CLI scan of 26 November 2026 (14 High, 7 Medium, 3 Low/Info for this repo).
The finding-by-finding record, with reasons for every false positive and accepted item, is in
[`armis-triage.md`](armis-triage.md).

**Result:** no open Critical, High or Medium findings. `npm audit`, OSV-Scanner, Semgrep, zizmor and gitleaks
report nothing, and no GPL dependency remains.

## What was fixed

**CI supply chain**
- Every GitHub Action is pinned to a full commit SHA (version in a comment).
- The workflow token is read-only, and checkout no longer keeps it on disk.
- Dependabot keeps actions and npm packages current, waiting 7 days before suggesting a new release.

**Dependencies**
- Upgraded the vulnerable packages through their parents (`@slack/bolt`, `@modelcontextprotocol/sdk`, `zod`,
  `fast-xml-parser` and dev tooling).
- One scoped override, `minimatch` 11.0.12 under `@oclif/core` 4, explained in the triage.
- Removed the GPL-3.0 `ffmpeg-static`. Showtime now uses the ffmpeg installed on the system.

**Code**
- **Paths:** every file under `.showtime/` is built through a shared `safeJoin`, which refuses `..`, absolute paths,
  NUL bytes and symlink escapes. Story names and step ids are allowlisted first. This closes path traversal through
  MCP tools, Copado record names and Robotic Testing artifacts.
- **Inputs:**
  - CLI story arguments, MCP inputs (strict schemas, length caps), config values and the AI-written demo script are
    all validated.
  - The generated Robot Framework suite escapes every value, so AI text cannot add keywords.
- **Processes:** no shell anywhere (a test enforces it). Values that could look like flags use the `--flag=value`
  form. Every spawn has a timeout and an output limit.
- **Program overrides:** `SHOWTIME_AGENTIA_BIN`, `SHOWTIME_FFMPEG`, `SHOWTIME_SF_BIN` and `SLACK_API_URL` work only
  with `--allow-custom-bins` (or under tests), as absolute paths or https/loopback URLs.
- **Approvals:** only the configured Slack approvers can approve or request changes. The Review Hub will not start
  without them.
- **Output:** Copado, AI and user text is escaped for Slack, HTML and Markdown. Printed lines are cleaned of control
  characters and terminal escape codes. Error text is redacted, and short secrets are fully masked.
- **Limits:** size caps on artifact archives, each unpacked entry, script files, feedback files and AI answers.

**Repository**
- Added `SECURITY.md` and repository metadata for the SBOM.
- Extended `.gitignore` (env variants, CSV scan outputs, key files).
- gitleaks found no secrets in the full history.

## Armis re-scan (11 December 2026)

The re-scan of `929b888` reported 5 findings (4 High, 1 Medium). All five are fixed in `dd6ffc8`: the Review Hub
checks the approver list in every handler, the "Open in UAT" button accepts only https links, the Copado note is
HTML-encoded, the narration folder is confined, and every path handed to ffmpeg is checked (no URLs, protocols or
option-like values). Details: `armis-triage.md`, rows #42–#46.

## Behaviour changes for users

1. **ffmpeg must be installed** (`brew install ffmpeg`, `apt-get install ffmpeg`, `winget install ffmpeg`), or set
   `"ffmpegPath"` in `.showtime/config.json`. `doctor` and the offline demo explain this when it is missing.
2. **Approvers are required.** Set `slack.approverIds` (Slack member IDs) in `.showtime/config.json`, or run
   `agentia showtime init --approver <ID>`. To let anyone in the channel decide, set `"allowAnyApprover": true`
   explicitly; `doctor` will warn about it.
3. **Test stand-ins need a flag.** The four override variables above are ignored, with a warning, unless
   `--allow-custom-bins` is passed.
4. **Stricter validation.** Story names, config values and script text that fail validation are now rejected with a
   message instead of being used.
5. **Feedback file format.** Comments in `.showtime/feedback/<story>.md` are quoted (`> `) line by line.

## How to verify

```bash
rm -rf node_modules && npm ci
npm run build && npm run typecheck && npm test && npm run lint   # 177 tests
npm audit                                                        # 0 vulnerabilities
examples/demo/try-offline.sh                                     # needs ffmpeg on PATH
```

Optional scanners (the commands used for the triage):

```bash
osv-scanner scan source -r .
zizmor .github/workflows
semgrep scan --config p/javascript --config p/typescript --config p/nodejs --config p/owasp-top-ten --config p/secrets --exclude local --exclude dist
npx license-checker --summary
gitleaks git --redact --log-opts=--all .
```

Tests that cover the fixes: `test/security.test.ts` (helpers), `test/hardening.test.ts` (no shell, output cleaning,
HTML escaping), the MCP traversal test in `test/pipeline.test.ts`, the recording and Robot tests in
`test/record.test.ts`, the Slack escaping and approver tests in `test/review.test.ts`, and the ffmpeg and approver
checks in `test/doctor.test.ts` and `test/ffmpeg.test.ts`.
