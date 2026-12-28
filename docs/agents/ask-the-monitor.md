# Ask the monitor

**Purpose.** Let visitors ask about the data in plain words and set up the map by asking. The site
follows the [open agentic web specification](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md),
so other agentic sites can find and load this network too.

**Trigger and schedule.** A visitor opens the panel and sends a message. Nothing runs on a schedule or
after the tab closes.

**Inputs.** The visitor's message, and the incidents and model the page has already loaded.

**Steps.**
1. `monitor_guide` answers questions about incidents and counts, and changes the map when asked.
2. For predictions, hot spots and reliability it asks `risk_analyst`, which reads the model, its backtest
   and the data's caveats.
3. Both use the page's own operations in `public/assistant/site-actions.js`.

| Action | Effect |
|---|---|
| `get_monitor_state`, `search_incidents`, `count_incidents`, `get_predictions`, `get_hot_spots` | Read only |
| `set_map_view`, `show_incident` | Change this visitor's view; the page's own controls undo it |

**Outputs.** Chat answers and a changed view in that visitor's browser. Nothing is stored on a server.

**Permissions and guardrails.** The visitor brings their own AI provider key. It is kept in their
browser and sent only to the provider they choose. No action sends, publishes or deletes anything. The
peer policy is closed: the agents contact no other site. When another site loads this network, it gets no
actions, because none are shared yet. The agents' instructions are public, in `public/cyber_monitor.hocon`.

**Human in the loop.** The visitor. Answers can be wrong; the panel says to check the source links.

**Logs and monitoring.** The panel's *Developer* button shows each step. The project keeps no chat logs.

**Failure modes.** If the assistant cannot start, the panel says so and the dashboard still works. Unknown
places or sectors are refused with a reason instead of a zero.

**Changing it.** Edit `public/cyber_monitor.hocon` or `public/agent-manifest.json`, then rebuild the generated
files (`cyber_monitor.network.json`, `agent-mcp.json`, `.well-known/`, `bridge/`) with the command at the top of the
`.hocon` file. Run `npm test`. `public/runtime/` is copied unchanged from the agentic-web repository.

**Change history.**
- 2026-12-28: created.
