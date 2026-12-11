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
