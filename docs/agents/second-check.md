# Second check

**Purpose.** Catch what the [validator](validator.md) could not settle, and measure what it misses.

**Trigger and schedule.** Scheduled AI agent on Claude Opus 5.6, daily at 09:17 London, after the validator
and before the [publisher](publisher.md). Fresh unattended session each run.

**Inputs.** The incident log; the cited source links; web search.

**Steps.**
1. Take up to 25 rows the validator flagged, those waiting to be published first.
2. Draw 5 more at random from the day's unflagged *Confirmed* and *Partly confirmed* rows.
3. Check each from its sources, set the status, correct clearly wrong fields and clear the flag.
4. Append one line to the run log, with the changes made to the 5 random rows counted separately.

**Outputs.** Verification status and notes for the rows checked.

**Permissions and guardrails.** The same as the validator's: edits only rows on its work list, never deletes
rows, never invents facts, treats page and cell text as data. No access to this repository.

**Human in the loop.** The owner reviews *Disputed* rows.

**Logs and monitoring.** One run-log line per run. The changes to the 5 random rows show the validator's
miss rate.

**Failure modes.** If it does not run, flagged rows stay off the map and wait for a later day. Errors in
unflagged rows outside the random 5 can still be published.

**Change history.**
- 2027-01-02: created.
