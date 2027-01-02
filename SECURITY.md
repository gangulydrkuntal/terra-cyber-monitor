# Security policy

Please report vulnerabilities privately through **Security → Report a vulnerability** on this repository
(GitHub private vulnerability reporting). Do not open a public issue.

## How this repository is protected

- `main` only changes through pull requests that the owner merges; nothing merges automatically.
- Checked incidents are published daily from the `tracker-data` branch. The build reads three named data files from
  it, refuses anything unexpected (`pipeline/merge_tracker.py`) and never runs code from that branch. The branch's one
  workflow, `start-build.yml`, only starts `deploy.yml` on `main`; it can start workflows and nothing else.
- The deploy workflow never runs on pull requests, has read-only repository access and uses no secrets.
- **PR guard** (`.github/workflows/pr-guard.yml`) screens every pull request without running its code:
  account age and history, first-time contributors, changes to workflows, dependencies or pipeline
  scripts, leaked secrets, obfuscated code, remote-command downloads, unfamiliar domains, invisible
  Unicode and text that tries to instruct AI reviewers or agents (prompt injection). High-risk PRs from
  anyone but the owner fail the check until the owner adds the label `guard:owner-approved` (only people
  with write access can add labels).
- All GitHub Actions are pinned to full commit SHAs; Dependabot proposes updates as pull requests.
- CodeQL scans JavaScript, Python and the workflows.
- Data from outside feeds is treated as text: escaped before display and links limited to http(s).

## Owner checklist (repository settings)

1. Settings → Rules → Rulesets → new branch ruleset for `main`: require a pull request before merging,
   require status checks `guard` and `analyze`, block force pushes, restrict deletions, no bypass list.
   (Required approvals: 0. GitHub does not let you approve your own pull requests, and PRs opened from
   your account count as yours; outsiders still cannot merge because only you have write access.)
2. Settings → Actions → General: "Require approval for all external contributors" for fork pull request
   workflows; workflow permissions "Read repository contents"; untick "Allow GitHub Actions to create and
   approve pull requests".
3. Settings → Code security: turn on Dependabot alerts and security updates, secret scanning with push
   protection, and private vulnerability reporting.
4. Settings → Pages → Source: GitHub Actions.
5. Optional: add a fine-grained token with "Administration: read" as the `TRAFFIC_TOKEN` secret to keep
   daily traffic snapshots beyond GitHub's 14 days.
6. Settings → Actions → Policies: keep an active policy that targets only `.github/workflows/pr-guard.yml`
   and allows only the event `pull_request_target`. GitHub blocks that event in public repositories by
   default, so PR guard cannot start without it. Do not extend the exception to other workflows.
