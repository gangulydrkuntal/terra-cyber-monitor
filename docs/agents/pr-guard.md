# PR guard agent

**Purpose.** Screen every pull request for signs of malicious or AI-driven tampering before a human
merges it.

**Trigger and schedule.** GitHub Action `pr-guard.yml` on every pull request (opened, updated, edited,
reopened, ready for review) and on every label change, including Dependabot's PRs. When several events
arrive together, only one run finishes; the others show as cancelled, which is normal.

**Inputs.** The PR's metadata, author account details and file diffs, read through the GitHub API.
The PR's code is never checked out or run; the guard script always comes from `main`.

**Steps.** Score the PR on weighted signals:

| Signal | Examples |
|---|---|
| Account | new account, no history, first-time contributor, from a fork, bot accounts (GitHub's own Dependabot from this repo is recognised) |
| Sensitive files | workflows, repository settings, dependencies, pipeline scripts, the page entry point |
| Secrets | tokens, keys and passwords in the diff |
| Prompt injection | text addressed to AI reviewers or agents ("ignore previous instructions…") |
| Hidden or obfuscated content | invisible Unicode, `eval`/base64 blobs, minified single lines |
| Remote execution | `curl … \| bash` and similar |
| Risky Actions patterns | `pull_request_target`, PR titles or bodies used inside scripts, `write-all` permissions, use of secrets |
| Other | crypto-miners, unfamiliar link domains, large deletions of attack data |

**Outputs.** One sticky comment with the score and findings; labels `guard:low`, `guard:medium` or
`guard:high`, and `guard:ai-suspect` when AI-targeted content is found. The check fails on high risk.

**Permissions and guardrails.** Read contents; write PR labels and comments only. Runs with
`pull_request_target` so it can label PRs from forks, which is why it never executes PR code. Text in
the PR is treated as data.

**Human in the loop.** A high-risk PR from anyone but the owner stays failed until the owner reads it
and adds `guard:owner-approved` (only people with write access can add labels). The owner's own PRs
get an advisory report.

**Logs and monitoring.** The PR comment and the Actions tab → *PR guard*.

**Required setting.** Since 2 December 2026 GitHub blocks `pull_request_target` in public repositories
unless an Actions policy allows it ([announcement](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/)).
The owner must keep an active policy under Settings → Actions → Policies that targets only
`.github/workflows/pr-guard.yml` and allows only the event `pull_request_target`. Without it the run
ends as "startup failure" and the PR gets no report or label. Keep the exception limited to this one
file: it is safe here because the workflow never checks out or runs PR code and uses no secrets
beyond the short-lived job token.

**Failure modes.** No guard comment on a PR means it was not screened, not that it is safe. It
screens text, not behaviour, so a well-disguised change can score low; it is an early warning, not a
replacement for review. Expected high scores on legitimate workflow changes.

**Change history.**
- 2026-12-21: created; stopped re-running on its own labels; Dependabot from this repo recognised.
- 2026-12-23: documented the Actions policy it needs, after GitHub's new default block stopped it from
  22 December, when the repository became public.
- 2026-12-28: every label change now runs the full screening. Skipping other people's labels had let
  Dependabot's own labels cancel the real run, so PR #25 was never screened.
