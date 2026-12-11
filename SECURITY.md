# Security policy

## Reporting a vulnerability

Please report security problems **privately**, not in a public issue:

- On GitHub, open the repository's **Security** tab and choose **Report a vulnerability** (private vulnerability
  reporting). Only the maintainers see the report.

Include what you found, how to reproduce it, and the version or commit. We aim to acknowledge reports within
5 working days and to tell you what we will do about them within 30 days. Please give us a reasonable chance to fix
the problem before you disclose it.

Never send real credentials, tokens, org IDs or customer data in a report. Showtime works with Copado, Salesforce and
Slack; if the problem is in one of those products rather than in Showtime, report it to that vendor.

## Supported versions

Only the latest commit on `main` gets security fixes.

## Security measures in place

| Area | Measure |
|---|---|
| Paths | Every file Showtime reads or writes under `.showtime/` goes through `safeJoin`, which refuses `..`, absolute paths, NUL bytes and symlink escapes. Story names and step ids are allowlisted before they become part of a path. MCP tools cannot choose paths. |
| Processes | Programs run with argument arrays only, never through a shell (a test enforces this). Values that could look like flags are passed as `--flag=value`; story IDs are allowlisted. Every spawn has a timeout and an output limit. |
| Program overrides | `SHOWTIME_AGENTIA_BIN`, `SHOWTIME_FFMPEG`, `SHOWTIME_SF_BIN` and `SLACK_API_URL` (test stand-ins) are ignored unless `--allow-custom-bins` is passed or `NODE_ENV=test`, and must be absolute paths to existing files (or an https/loopback URL). |
| AI and Copado data | Copado AI output and story text are untrusted: the demo script is validated against a strict schema (known actions only, no control characters, length limits), and the generated Robot Framework suite escapes every value so it cannot add keywords. |
| MCP server | Strict input schemas (unknown fields rejected, length caps). There is no tool that approves, promotes or deploys. The tool that writes (`showtime_run`) returns a plan first and needs `confirm: true` after the user agrees. |
| Approvals | Only the Slack members in `slack.approverIds` can approve or request changes. With none configured, the Review Hub refuses to start. Showtime never promotes or deploys: an approval only records the decision. |
| Output encoding | Values from Copado, the AI, Slack users and comments are escaped for Slack mrkdwn, HTML (video cards) and Markdown (feedback files), and cleaned of control characters and terminal escape codes before they are printed or logged. |
| Secrets | Slack tokens live in `.env` (git-ignored) and are never printed: `doctor` shows only whether they are set. The one-time Salesforce login link goes to the robot as a variable and is never saved or logged. Error text from other programs is redacted before it is shown. |
| Resource limits | Size caps on artifact archives and each unpacked file, scripts, feedback files and AI answers; bounded polling and retries. |
| Shared org | Writes to Copado take the shared playground lock (`~/hackathon/.org-busy`), created exclusively and never followed through a symlink. |
| Supply chain | GitHub Actions pinned to full commit SHAs, read-only workflow token, no persisted checkout credentials, Dependabot for actions and npm with a 7-day cooldown. No runtime dependency runs an install script. No GPL dependency (Showtime uses the system ffmpeg). |

The most recent review is in [`docs/security/armis-triage.md`](docs/security/armis-triage.md).
