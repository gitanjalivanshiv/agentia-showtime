# Security triage: Armis scan of 26 Nov 2026 (agentia-showtime)

Armis reported **24 findings** for this repo (14 High, 7 Medium, 3 Low/Info) but we do not have the per-finding
`findings.csv`. This table rebuilds the list from `npm audit` (run 11 Dec 2026), `npm ls`, and a manual review of
every place that touches files, spawns processes, logs, renders HTML/Slack/Markdown, or exposes an MCP tool,
plus Semgrep 1.189 (`p/javascript`, `p/typescript`, `p/nodejs`, `p/owasp-top-ten`, `p/secrets`), OSV-Scanner 2.7.1,
zizmor 1.33.1 and license-checker. When the Armis CSV arrives, cross-check it against this table and close any gaps.

Baseline scanner results (11 Dec 2026, before any fix):

| Tool | Result |
|---|---|
| Semgrep | 5 findings, all `github-actions-mutable-action-tag` (#1). No code findings: the code issues below come from the manual review. |
| zizmor | 10: 5 High `unpinned-uses` (#1), 3 Medium `excessive-permissions` (#2), 2 Medium `artipacked` (#38) |
| OSV-Scanner | 12 vulnerable packages, the same set as npm audit (#3–6, #23–26) |
| npm audit | 27 entries (1 Critical, 3 High, 23 Medium), counting parents that only carry a vulnerable child |
| license-checker | 494 packages. Restricted: `ffmpeg-static` GPL-3.0-or-later (#7). Other non-permissive licences, all fine: `lightningcss` MPL-2.0 (dev-only, via vitest → vite; file-level copyleft, not bundled); `parse-cache-control` BSD (goes away with `ffmpeg-static`); `spdx-exceptions` CC-BY-3.0 (data, dev-only). No component points to `SEE-LICENSE-IN-LICENSE.md`. |

Assumptions used when grading: MCP tool inputs come from an AI agent that may be prompt-injected; Copado story
text, Copado AI output, Slack payloads and Robotic Testing artifacts are all untrusted data.

**Status key:** *Fix* (planned, step noted) · *FP* (false positive, with reason) · *Accept* (with reason).
Final statuses (Fixed + commit) are filled in at Step 6.

## Findings

| # | Source | Severity | CWE | Location | Real issue? | Planned fix | Step |
|---|---|---|---|---|---|---|---|
| 1 | Armis pattern / manual | High | CWE-1357 | `.github/workflows/ci.yml` (5 refs: `checkout@v4` ×2, `setup-node@v4` ×2, `upload-artifact@v4`) | Fix. Mutable tags. | Pin each to its full commit SHA, tag in a comment. Add Dependabot for `github-actions` and `npm`. | 1 |
| 2 | Armis pattern / manual | Info | CWE-250 | `.github/workflows/ci.yml` | Fix. No top-level `permissions`. | `permissions: contents: read` at top level. | 1 |
| 3 | npm audit | High | several | `undici@8.11.2` via `@slack/bolt` → `@slack/socket-mode` | Fix. 8 advisories (TLS options dropped, DoS, cache poisoning). | Upgrade `@slack/bolt` (or override `undici` to the patched release). | 2 |
| 4 | npm audit | High | CWE-400 | `body-parser@2.3.0` via `@modelcontextprotocol/sdk` → `express` | Fix. We use stdio only, so it is not reachable, but the SBOM still lists it. | Upgrade the MCP SDK / override. | 2 |
| 5 | npm audit | **Critical** | CWE-78/88 | `cross-spawn@7.0.6` via MCP SDK, `eslint`, `oclif` | Fix. Windows-only command injection; we don't spawn batch files, but it is easy to patch. | Upgrade parents / override. | 2 |
| 6 | npm audit | High | CWE-770 | `zod@4.6.5` (direct) | Fix. Memory exhaustion on oversized constrained collections; we validate AI and Copado output with zod. | Upgrade `zod` to ≥ 4.6.6. | 2 |
| 7 | Armis (licence) | High | Licence | `ffmpeg-static@5.3.0` (GPL-3.0-or-later) | Fix. Restricted licence in a marketplace package. | Remove it. Use system `ffmpeg` from `PATH`, or an absolute `ffmpegPath` in `.showtime/config.json`. `doctor` checks it and gives install hints. CI installs ffmpeg with apt. Update README, NOTICE, `docs/decisions.md` D1. | 2/4 |
| 8 | manual | High | CWE-22/73 | `src/mcp/server.ts:40,52,79,106` → `showDir()` `src/script/files.ts:9`, `feedbackPath()` `src/review/store.ts:57` | Fix. MCP `story` goes straight into paths: `showtime_feedback` with `story: "../../../x"` reads any `*.md` file, and `showtime_status` reads `show.json`/`decision.json` from any folder. | Strict zod schemas (`.strict()`, story pattern, length caps). Every path built through `safeJoin(root/.showtime, …)`. | 3 |
| 9 | manual | High | CWE-88/20 | Story argument of every CLI command and MCP tool → `agentia cicd work get <story>` `src/agentia/copado.ts:90` | Fix. A value starting with `-` becomes an `agentia` flag. | Validate story names/IDs against an allowlist pattern with no leading `-`, before any spawn or path. | 3 |
| 10 | manual | High | CWE-73 | `src/pipeline.ts:114`, `src/watch.ts:44-55`: Copado's `story.name` becomes a folder name | Fix. A Copado record name is not ours to trust. | Validate `story.name` from Copado with the same pattern; refuse anything else. | 3 |
| 11 | manual | High | CWE-22 | `src/record/record.ts:64` with ids from `src/record/parse.ts:42` | Fix. The step id parsed out of the Robotic Testing `output.xml` (`SHOWTIME_STEP_START:(\S+)`) becomes a file name: `01-../../x.png` writes outside `frames/`. | Accept only ids that are in the script (`^[a-z0-9-]+$`). Write through `safeJoin`. | 3 |
| 12 | manual | High | CWE-94 | `src/record/robot.ts:19-27,54` | Fix. Robot Framework uses a single **tab** as a separator, but `esc()` only collapses 2+ whitespace. AI-written `target`/`value` with a tab can add Robot keywords (e.g. `Evaluate`), which run in Robotic Testing while holding the org login link. `wait` passes `value` straight to `Sleep`. | Replace every tab, CR, LF and control character. Allow only a duration pattern for `wait`. Tighten the script schema (no control characters). Add tests. | 3 |
| 13 | Armis pattern (CWE-426) | High | CWE-426 | `SHOWTIME_AGENTIA_BIN` `src/agentia/client.ts:157` | Fix. An env var picks which program gets spawned. | Honour only when `NODE_ENV=test` or `--allow-custom-agentia-bin`; require an absolute path to an existing regular file; warn. | 3 |
| 14 | manual | High | CWE-426 | `SHOWTIME_FFMPEG` `src/util/ffmpeg.ts:20`, `SHOWTIME_SF_BIN` `src/record/frontdoor.ts:9,34` | Fix. Same pattern as #13. | Same guard. ffmpeg: `PATH` or the config's absolute `ffmpegPath`. | 3 |
| 15 | manual | High | CWE-522 | `SLACK_API_URL` `src/pipeline.ts:187`, `src/doctor.ts:60` | Fix. An env var redirects the **bot token** to any host. | Same test-only guard, and require `https://` (or a loopback host under test). | 3 |
| 16 | manual (§5 note) | High | CWE-306 | `src/config.ts:20`, `src/review/hub.ts:69`, `src/review/decide.ts:77` | Fix. With no `approverIds`, **anyone in the channel** can approve or request changes. | Fail closed: `serve` refuses to start without at least one approver ID (or an explicit `allowAnyApprover: true`). Non-approvers get a polite refusal (already there). **User-visible change.** | 3 |
| 17 | manual | Medium | CWE-116 | `src/review/payloads.ts:55,56,84-85,111,114,137` | Fix. Feature title and summary (AI output), display names and comments go into Slack mrkdwn unescaped, so `<!channel>` or `<https://evil|Approve>` render. | `escapeSlackMrkdwn` (`&`, `<`, `>`) on every untrusted value. | 3 |
| 18 | manual | Medium | CWE-20 | `src/review/hub.ts:75,87,116` | Fix. Story from a button `value` / modal `private_metadata` is used as a path. Slack signs these payloads, but they are still checked. | Validate with the story pattern before use. | 3 |
| 19 | manual | Medium | CWE-20 | `src/mcp/server.ts` input schemas | Fix. No `.strict()`, no length caps on `hint` (it goes into the AI prompt). | Strict schemas, `hint` ≤ 1000 characters. | 3 |
| 20 | manual | Medium | CWE-770 | `src/record/record.ts:53` (`unzipSync` of the whole artifact zip) | Fix. No size cap (zip bomb from artifacts). | Cap the archive size, and unzip only `output.xml` and the screenshots we need, with a per-file cap. | 3 |
| 21 | manual | Medium | CWE-117 | `src/review/hub.ts:77,89`, `src/watch.ts:86,109`, `src/commands/showtime/status.ts:22-28`, `src/lock.ts:33` | Fix. Copado titles, Slack comments, CLI error text and lock-file contents are printed with control characters and ANSI codes intact. | `sanitizeForLog` on every untrusted value printed. | 3 |
| 22 | manual | Medium | CWE-522 | `src/agentia/client.ts:70`, `src/narrate/tts.ts:25`, `src/edit/render.ts:68` | Fix. Error text from `agentia`, `say` and `ffmpeg` is passed on as is. | `redactSecrets` on error text (short secrets fully masked). | 3 |
| 23 | npm audit | Medium | several | `hono@4.13.13`, `@hono/node-server@2.1.4`, `fast-uri@3.1.8`, `qs@6.16.0`, `ip-address@10.7.3` (all via MCP SDK) | Fix. | Upgrade the MCP SDK; override only what it doesn't fix. | 2 |
| 24 | npm audit / Armis | Medium | CWE-1333/400 | `minimatch@10.2.6` via `@oclif/core@4`, `eslint`, `oclif`, `typescript-eslint` | Fix. npm audit now flags up to 11.0.7, so Armis's 11.0.1 target is not enough. | `@oclif/core` 5.x (major) or an override to the latest patched minimatch. Retest the oclif commands. | 2 |
| 25 | npm audit / Armis | Low (Armis) / Medium (npm) | CWE-400 | `fast-xml-parser@5.11.2` (direct, used in `src/record/parse.ts`) | Fix. npm audit says `<=5.12.0` is affected, so Armis's 5.12.0 target is not enough. | Latest patched 5.x. `parse.ts` tests cover the parsing. | 2 |
| 26 | npm audit | Medium (dev only) | — | `glob`/`shelljs` via `shx@0.3.3` | Fix. Dev-only (build script). | `shx@0.4` or replace with `node -e`/`rimraf`. | 2 |
| 27 | manual | Low | CWE-88 | `src/agentia/copado.ts:177` (`--technical-specifications <note>`), `:106` (`-p <prompt>`) | Fix. A value that starts with `-` could be read as a flag. | Pass as `--flag=value`. | 3 |
| 28 | manual | Low | CWE-73 | `SHOWTIME_ROOT` and the `.showtime-root` pointer `src/config.ts:68-82` | Fix. A pointer file in a parent folder redirects all state. | Require an absolute path to an existing folder with a valid `.showtime/config.json`, and show where state is read from in `doctor`. | 3 |
| 29 | manual | Low | CWE-20 | Voice name `src/narrate/tts.ts:20` | Fix. It's an array argument (not injectable), but unchecked. | Validate against `say -v '?'`, with a pattern for the config value. | 3 |
| 30 | manual | — | CWE-116 | `src/edit/templates.ts` (HTML frame templates) | **FP.** Every interpolated value already goes through `esc()` (`& < > "`), and all attributes are double-quoted. | Move `esc` to the shared `escapeHtml` and add an injection test. | 3 |
| 31 | manual | — | CWE-367 | `src/lock.ts:31` | **FP** for creation: `flag: 'wx'` is `O_CREAT|O_EXCL`, which refuses to follow a symlink. Display of its contents is covered by #21. | — | — |
| 32 | manual | — | CWE-78 | All `execa` calls | **FP.** Every call uses an argument array; none uses `shell: true`. `say` already puts `--` before the text. | Add `maxBuffer` where missing. Add a lint rule or test that forbids `shell: true`. | 3 |
| 33 | manual | — | CWE-78 | `src/commands/showtime/script.ts:58` (`$EDITOR`) | **Accept.** CLI only, opt-in `--edit`, and the user's own shell environment chooses the editor (standard Unix convention). | — | — |
| 34 | manual | — | CWE-73 | CLI `--fallback <file>`, `install-skill --dir` | **Accept** with normalisation. The user chooses these paths on the command line; they are not reachable from MCP. | `path.resolve` and refuse to write through a symlink in `install-skill`. | 3 |
| 35 | brief §5 | — | CWE-306 | Agentforce REST endpoint | **N/A.** The stretch REST API was never built; Review Hub runs only over Slack Socket Mode (outbound connection, no listening port). | — | — |
| 36 | manual | Info | — | `npm run lint` fails locally | Housekeeping. ESLint scans the git-ignored `local/` folder. CI (clean clone) is not affected. | Add `local/` to the ESLint ignores. | 1 |
| 38 | zizmor | Medium | CWE-522 | `.github/workflows/ci.yml` `actions/checkout` ×2 | Fix. `persist-credentials` defaults to true, so the job token stays in `.git/config` for later steps. | `persist-credentials: false`. | 1 |
| 39 | manual (Step 3) | Medium | CWE-94 | `src/record/robot.ts:82` | Fix. The generated robot built its base URL with `Evaluate '/'.join('''${url}'''…)`, which pastes the live page URL into Python source. | Use Robot's `$url` variable syntax with `urllib.parse.urlsplit`, so the URL is passed as a value. | 3 |
| 40 | manual (Step 3) | Low | CWE-117/116 | `src/review/note.ts`, `src/review/store.ts:appendFeedback` | Fix. A Slack display name or comment could hold `[/Showtime review]` or a Markdown heading and forge a decision entry in the Copado note or the feedback file the developer's agent reads. | Single-line fields with block markers neutralised in notes; feedback comments quoted line by line, names escaped. | 3 |
| 41 | gitleaks / manual (Step 5) | Low | CWE-200 | Git history: commit `72d8e56` added `examples/demo/.sf/orgs/<org ID>/…` (Salesforce CLI source tracking); `fc33d07` removed it | **User decision.** No credential (only the org ID, metadata names and revision counters), so nothing to revoke. But it puts a playground org ID in the public history, against the repo's own "no org IDs" rule. | Rewriting public history is the owner's call. Not done. `.sf/` has been git-ignored since `fc33d07`. | 5 |
| 37 | brief §4 Step 5 | — | CWE-798 | Git history (29 commits) | Pending. Armis scanned only the latest commit. A grep of tracked files at HEAD found only placeholder tokens (`xoxb-your-bot-token`, `xoxb-fake`). | gitleaks over the full history. | 5 |

## Counts (pre-fix)

| Severity | Count |
|---|---|
| Critical | 1 (#5) |
| High | 14 (#1, 3, 4, 6–16) |
| Medium | 11 (#17–26, 38) |
| Low / Info | 5 (#2, 27–29, 36) |
| False positive / Accept / N/A | 6 (#30–35) |

Armis reported 14 High / 7 Medium / 3 Low+Info. Our list is a superset: npm audit has newer advisories than the
scan (zod, cross-spawn, fast-xml-parser ≤ 5.12.0, minimatch ≤ 11.0.7), and the manual review found issues
in recording and Slack that Armis may have grouped differently.

## Step 2 notes: dependencies

Upgraded direct dependencies (all within their current major): `zod` 4.6.7, `fast-xml-parser` 5.12.1,
`@slack/bolt` 5.2.0 (brings `@slack/socket-mode` 3.2 and a patched `undici`), `@slack/web-api` 8.8.0,
`@modelcontextprotocol/sdk` 1.32.2 (patched `body-parser`, `hono`, `@hono/node-server`, `fast-uri`, `qs`,
`ip-address`, `cross-spawn`), plus `execa`, `fflate`, `playwright`; dev: `shx` 0.4.0, `eslint` 10.16,
`typescript-eslint` 8.75, `vitest` 5.1, `prettier` 3.10. Removed `ffmpeg-static`, the only package with an install
script.

**One override**, in `package.json`: `"overrides": {"@oclif/core": {"minimatch": "11.0.12"}}`.
The newest `@oclif/core` 4.x (4.14.0) still depends on `minimatch@^10`, and every 10.x is affected. The fix npm
offers is `@oclif/core` 5, a major upgrade of the framework the Agentia CLI host loads the plugin into, so it could
break plugin loading. `@oclif/core` 4 imports only the named `minimatch()` function (`lib/config/plugin-loader.js`),
which 11.x keeps unchanged. Build, typecheck, all tests and the offline demo pass with the override. Remove it when
`@oclif/core` 4 depends on a patched minimatch, or when the plugin moves to `@oclif/core` 5.

Not upgraded on purpose: `typescript` 7, `oclif` 6, `@types/node` 26 (majors with no security fixes).

After Step 2: `npm audit` 0 vulnerabilities; OSV-Scanner 0 vulnerable packages; license-checker finds no GPL package.
`fsevents` (optional macOS dependency of the dev tooling) has an install script that npm 11 holds for review; it is
not part of the published plugin.

## Step 3 notes: code weaknesses

Shared module `src/security/`:

| Helper | What it does |
|---|---|
| `safeJoin(root, …parts)` | Rejects empty, absolute, `..`, NUL and Windows-absolute parts; resolves and requires the result inside `root`, re-checked after resolving symlinks (`fs.realpath` of the nearest existing parent). |
| `assertStoryName` / `isStoryName` | `^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$`: Copado names (`US-0000036`) and record IDs; never a leading `-`. Also `STEP_ID_RE`, `SLACK_USER_RE`, `SLACK_CHANNEL_RE`, `SF_ALIAS_RE`, `VOICE_RE`. |
| `sanitizeForLog` | Strips ANSI escapes, C0/C1 controls, line/paragraph separators and bidi overrides; one line; truncates. |
| `redactSecrets` / `maskSecret` | Masks Slack, GitHub and `sk-` tokens, bearer tokens, Salesforce session IDs and secret-looking parameters. Values under 8 characters are fully masked. |
| `escapeHtml`, `escapeSlackMrkdwn`, `escapeMarkdown` | HTML (`& < > " '`), Slack (`& < >`), Markdown (formatting characters, one line). |
| `overrideBin`, `overrideSlackApiUrl` | The CWE-426 guard: env overrides only under `NODE_ENV=test` or `--allow-custom-bins`, absolute path to an existing regular file, warning printed; `SLACK_API_URL` only https or loopback http. |

Where they are applied:

- **Paths (#8, #10, #11, #18):** `showDir`, `scriptPath`, `feedbackPath`, the hints file, review/decision/show files, the video folder, artifacts, frames and `session.robot` all go through `assertStoryName` + `safeJoin`. Story names from Copado that fail the allowlist are skipped by `watch`; `status` lists only valid, non-symlink folders. Frame names use only step ids that are in the script.
- **Input validation (#9, #19, CWE-20):** every command's story argument is parsed with `assertStoryName`. MCP tools use `.strict()` zod objects (unknown fields rejected), the story allowlist and `hint` ≤ 1000 characters. Config: channels, approver IDs, `sfAlias`, voice name and rate, lengths, https `uatUrl`, absolute `ffmpegPath`. The script schema rejects control characters in every text field and caps lengths.
- **Commands (#27, CWE-78/88):** values that may start with `-` are passed as `--flag=value` (`--prompt`, `--technical-specifications`, `--work-id`, `--replace`), and story IDs are checked before they reach `agentia`. A test fails the build if `src/` ever uses `shell: true`, `execaCommand`, `execSync` or `child_process`.
- **Robot (#12, #39):** `esc()` turns tabs/CR/LF/controls into spaces, escapes `${…}`, `#` and a leading `name=`; `wait` accepts only a duration.
- **Overrides (#13–15):** `SHOWTIME_AGENTIA_BIN`, `SHOWTIME_FFMPEG`, `SHOWTIME_SF_BIN`, `SLACK_API_URL` guarded as above.
- **Approvals (#16):** `mayDecide` fails closed. `serve` refuses to start and `doctor` fails the new "Approvers" check unless `slack.approverIds` has an ID or `slack.allowAnyApprover` is `true` (doctor warns then). `init --approver <ID>` (repeatable) writes them.
- **Slack (#17):** every Copado, AI, user and comment value is escaped; the video link must be https.
- **Resource limits (#20, CWE-770):** artifact archive ≤ 200 MB, `output.xml` ≤ 50 MB and each screenshot ≤ 20 MB, unpacking only the entries needed; `maxBuffer` and timeouts on every spawn; script and fallback files ≤ 256 KB; feedback returned over MCP ≤ 256 KB; AI answers ≤ 100,000 characters; story lists ≤ 100.
- **Logs and secrets (#21, #22):** `ShowtimeCommand` cleans every printed line (`log`, `logToStderr`, errors in `catch`) with `sanitizeForLog` per line plus `redactSecrets`. Error text from `agentia`, `say`, `ffmpeg` and Slack is cleaned and redacted; the lock file is read without following symlinks, at most 1 KB.
- **Other:** `.showtime-root` pointer must be an absolute path (#28); `install-skill` refuses to delete or write through symlinks (#34); HTML templates use the shared `escapeHtml` (#30).

**User-visible changes (Step 3):**

1. `agentia showtime serve` will not start without `slack.approverIds` (or an explicit `"allowAnyApprover": true`). **The current local `.showtime/config.json` has no approvers, so add them before the next Slack demo.** `doctor` fails the new "Approvers" check until then.
2. `SHOWTIME_AGENTIA_BIN`, `SHOWTIME_FFMPEG`, `SHOWTIME_SF_BIN` and `SLACK_API_URL` are ignored (with a warning) unless `--allow-custom-bins` is passed or `NODE_ENV=test`. The private rehearsal kit in `local/` relies on them: add `export NODE_ENV=test` to `local/video/rehearse/setup.sh` or pass the flag.
3. `agentia` is now called with `--prompt=…`, `--technical-specifications=…`, `--work-id=…` and `--replace=…` (same flags, `=` form). The rehearsal fake `agentia.mjs` in `local/` reads the space-separated form and needs updating.
4. Story arguments, config values and script text that fail validation are rejected with a message instead of being used.
5. Feedback files quote each comment line with `> `.

## Step 4 notes: licences and package metadata

- `package.json` already had `"license": "MIT"` and the repo a `LICENSE` file; the lockfile's root entry also says
  MIT. Added `repository`, `homepage` and `bugs`, so the SBOM root component carries supplier and source details.
- No dependency points to `SEE-LICENSE-IN-LICENSE.md`: this repo does not depend on any `@copado/*` package
  (Copado is reached only by spawning the `agentia` CLI, which the user installs separately and which is not bundled).
- Non-permissive licences left, all acceptable: `lightningcss` MPL-2.0 (dev-only via vitest → vite, not bundled),
  `spdx-exceptions` CC-BY-3.0 (licence data, dev-only). The GPL `ffmpeg-static` is gone (Step 2).
- Added `SECURITY.md` (private reporting through GitHub, supported versions, measures in place).

## Step 5 notes: secrets in git history

- `gitleaks git --redact --log-opts=--all` (v8.30.1, default rules) over all 51 commits on all refs: **no leaks found**.
- No `.env` file other than `.env.example` was ever committed. Emails in history are only GitHub noreply addresses
  and commit trailers; Salesforce domains are only the `example.my.salesforce.com` placeholder.
- One hygiene finding (#41): a Salesforce org ID in history through a committed `.sf/` source-tracking folder (no
  credentials). History was **not** rewritten; that is the owner's decision.
- `.gitignore` now also covers `.env.*` (except `.env.example`), `*.csv`, key files (`*.pem`, `*.key`, `*.p12`) and
  any `fixtures/**/raw/`, in addition to `.env`, `.sf/`, `.sfdx/`, `.showtime/`, `.showtime-demo/`, `local/` and
  `.security-scan/`.

## Final status (Step 6, 11 Dec 2026)

Commits are on `main`. Helpers for all Step 3 fixes are in `b92e69c`.

| # | Severity | Final status |
|---|---|---|
| 1 | High | **Fixed** `a3fdfb2` (actions pinned to SHAs) |
| 2 | Info | **Fixed** `a3fdfb2` (`permissions: contents: read`) |
| 3 | High | **Fixed** `4b62917` (undici via `@slack/bolt` 5.2.0) |
| 4 | High | **Fixed** `4b62917` (body-parser via MCP SDK 1.32.2) |
| 5 | Critical | **Fixed** `4b62917` (cross-spawn) |
| 6 | High | **Fixed** `4b62917` (zod 4.6.7) |
| 7 | High | **Fixed** `0170619`, `4b62917` (`ffmpeg-static` removed; system ffmpeg) |
| 8 | High | **Fixed** `7f86eb5` (MCP paths confined, story allowlist) |
| 9 | High | **Fixed** `7f86eb5` (story IDs validated before `agentia`) |
| 10 | High | **Fixed** `7f86eb5` (Copado names validated; invalid skipped) |
| 11 | High | **Fixed** `7f86eb5` (frame names only from script step ids, `safeJoin`) |
| 12 | High | **Fixed** `7f86eb5` (Robot escaping, `wait` duration only, schema) |
| 13 | High | **Fixed** `7f86eb5` (`SHOWTIME_AGENTIA_BIN` guard) |
| 14 | High | **Fixed** `7f86eb5` (`SHOWTIME_FFMPEG`, `SHOWTIME_SF_BIN` guard) |
| 15 | High | **Fixed** `7f86eb5` (`SLACK_API_URL` guard, https/loopback only) |
| 16 | High | **Fixed** `7f86eb5` (approvals fail closed) |
| 17 | Medium | **Fixed** `7f86eb5` (Slack mrkdwn escaping) |
| 18 | Medium | **Fixed** `7f86eb5` (Slack payload story validated) |
| 19 | Medium | **Fixed** `7f86eb5` (strict MCP schemas, caps) |
| 20 | Medium | **Fixed** `7f86eb5` (artifact size caps, selective unzip) |
| 21 | Medium | **Fixed** `7f86eb5` (all printed lines cleaned) |
| 22 | Medium | **Fixed** `7f86eb5` (error text redacted) |
| 23 | Medium | **Fixed** `4b62917` (hono, @hono/node-server, fast-uri, qs, ip-address) |
| 24 | Medium | **Fixed** `4b62917` (minimatch 11.0.12 override under `@oclif/core` 4; reason above) |
| 25 | Low/Medium | **Fixed** `4b62917` (fast-xml-parser 5.12.1) |
| 26 | Medium | **Fixed** `4b62917` (shx 0.4.0) |
| 27 | Low | **Fixed** `7f86eb5` (`--flag=value`) |
| 28 | Low | **Fixed** `7f86eb5` (pointer must be absolute) |
| 29 | Low | **Fixed** `7f86eb5` (voice name pattern) |
| 30 | — | **False positive** (all values were escaped); now uses shared `escapeHtml` `7f86eb5` |
| 31 | — | **False positive** (`wx` = `O_EXCL`); lock read hardened `7f86eb5` |
| 32 | — | **False positive** (argument arrays only); enforced by a test `7f86eb5` |
| 33 | — | **Accepted** (`$EDITOR` is the user's own choice, opt-in `--edit`, CLI only) |
| 34 | — | **Accepted** (user-chosen CLI paths); symlink guard added `7f86eb5` |
| 35 | — | **N/A** (no REST endpoint exists) |
| 36 | Info | **Fixed** `80d9108` |
| 37 | — | **Done** `5498760`: gitleaks, 51 commits, no leaks |
| 38 | Medium | **Fixed** `a3fdfb2` (`persist-credentials: false`) |
| 39 | Medium | **Fixed** `7f86eb5` (no URL pasted into Python) |
| 40 | Low | **Fixed** `7f86eb5` (notes and feedback can't be forged) |
| 41 | Low | **Open: owner decision.** Org ID in public git history (no credential). Rewriting history not done. |

**Open findings by severity:** Critical 0 · High 0 · Medium 0 · Low 1 (#41, owner decision).

### Scanners before → after

| Tool | Before (11 Dec, pre-fix) | After |
|---|---|---|
| npm audit | 27 (1 Critical, 3 High, 23 Medium) | **0** |
| OSV-Scanner 2.7.1 | 12 packages, 31 advisories | **0** |
| Semgrep 1.189 (5 rulesets) | 5 | **0** |
| zizmor 1.33.1 | 10 (5 High, 5 Medium) | **0** (3 low-confidence findings suppressed by zizmor's defaults) |
| license-checker | 1 GPL package | **0** GPL |
| gitleaks 8.30.1 (full history) | — | **0** |

Not re-run: `armis-cli` (not installed here). When Copado re-scans, or `findings.csv` arrives, map each Armis ID to a row above.

## Armis re-scan of `929b888` (scan 6b1bd2f7, 11 Dec 2026)

Armis reported 5 findings (4 High, 1 Medium, no Low) and filtered 43 as non-exploitable. All five are fixed.
Armis's suggested patches were not applied as-is: the narration one would confine to the working directory
(Showtime's root is not always the cwd) and the ffmpeg one would reduce paths to a bare file name (breaking every
render).

| # | Armis | Sev | Location | Assessment | Fix |
|---|---|---|---|---|---|
| 42 | CWE-862 | High | `src/review/hub.ts` approve handler | Already enforced, one call deeper: `applyDecision` checks `mayDecide` and fails closed. The scanner could not see that. | The approve handler and the changes-form submit now also check the approver list before any decision logic (defence in depth); tests drive the handlers with a mocked Bolt app. |
| 43 | CWE-116 | High | `src/review/payloads.ts` "Open in UAT" button | Config already requires an https `uatUrl`, but the payload builder trusted its input. | The button URL goes through `safeLink` (plain https only); otherwise the button is left out. |
| 44 | CWE-116 | High | `src/review/note.ts` | The note is plain text, but Copado's Technical Specifications field may be shown as rich text. | Name and comment are HTML-encoded after the existing single-line and block-marker cleaning; the video link is included only if it is plain https. |
| 45 | CWE-22 | High | `src/narrate/narrate.ts` | The folder is built by `render` from `showDir` (allowlisted story name, `safeJoin`), so not reachable from outside; but `narrate` did not check. | `narrate` requires an absolute folder without `..` or control characters, checks each clip id against the step-id pattern, and builds file names with `safeJoin`; `render` builds its work folders with `safeJoin`. |
| 46 | CWE-73 | Medium | `src/edit/ffmpeg-cmd.ts` | Paths are Showtime's own, but ffmpeg also accepts URLs and protocols. | `mediaPath()` checks every input and output path: no URL or protocol (`http:`, `concat:`, `pipe:`), no leading `-`, no `..`, no control characters, known media extensions only. |

Open after this: Critical 0 · High 0 · Medium 0 · Low 1 (#41, org ID in git history: owner decision).
