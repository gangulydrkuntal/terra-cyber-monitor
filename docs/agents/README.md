# Agents

Six agents keep the dashboard's data fresh, checked and safe, and a seventh page covers the assistant visitors talk to. Three are scheduled AI agents that work
on the project's incident log; three are GitHub Actions in this repository.

| Agent | Kind | Runs | Writes to | Human step |
|---|---|---|---|---|
| [Collector](collector.md) | Scheduled AI agent | Daily 07:41 London | incident log (new rows, *Unverified*) | none |
| [Validator](validator.md) | Scheduled AI agent | Daily 08:41 London | verification columns of the log | owner reviews *Disputed* rows |
| [Publisher](publisher.md) | Scheduled AI agent | Daily 09:53 London | data files on the `tracker-data` branch | none for checked rows |
| [Live feed job](live-feed.md) | GitHub Action | After each publish, and daily 10:17 UTC | the deployed site only | none (never commits) |
| [Ask the monitor](ask-the-monitor.md) | Agent network in the visitor's browser | When a visitor asks | that visitor's view only | the visitor |
| [PR guard](pr-guard.md) | GitHub Action | Every pull request | PR labels and one comment | owner approves high-risk PRs |
| [Head-office finder](head-office-finder.md) | Script + GitHub Action | By hand | an artifact with `data/geocode-cache.csv` | owner reviews matches, merges via PR |

All agent runs are logged: the scheduled AI agents append one line each to the run log (`data/agent-log.md`
here), and the Actions keep their own run history under the Actions tab. The **Agents at work** pop-up
on the site replays this pipeline.

## Page template

Every agent page has the same sections: Purpose · Trigger and schedule · Inputs · Steps · Outputs ·
Permissions and guardrails · Human in the loop · Logs and monitoring · Failure modes · Change history.

The scheduled AI agents' pages describe what they do and the rules they follow; their full instructions are
kept outside the repository so they cannot be copied or used to manipulate the agents.
