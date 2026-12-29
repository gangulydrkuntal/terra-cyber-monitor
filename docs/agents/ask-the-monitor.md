# Ask the monitor

**Purpose.** Let visitors ask about the data in plain words and set up the map by asking. The network
is published as files on the site, so other sites that use the same runtime can find and load it.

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

Filters cover the same fields as the page: place, sector, attack type and vector, severity, source strength, threat
actor, location precision, and whether an incident was reported to have caused an outage. Searches and counts can also
use US state, time of day and check status. Everyday words ("hospitals", "UK", "zero-day") are matched to the data's own names by the
list `WORDS` in `public/assistant/queries.js`; add a word there when visitors use one that is missing. `npm test` fails if
a page filter or data field is not covered. Counts come with the same headline numbers the
page shows above the map.

**The window.** Drag its left or bottom edge, or the corner between them, to resize it (arrow keys work on a focused
edge). The title bar has minimise, bigger and close buttons. The size is remembered in the browser. On small screens
the window fills the width and can be minimised.

**Outputs.** Chat answers and a changed view in that visitor's browser. Nothing is stored on a server.

**The visitor's AI key.** The site has no key of its own and pays for nothing. Without a key, the panel opens on the
key form: paste a key from Google AI Studio, Groq, OpenAI, Anthropic, OpenRouter or Otari, or connect an OpenRouter or
Otari account. The key is saved in that browser's local storage and sent only to the chosen provider. *Change key* and
*Remove my key* are at the top of the panel; removing it here does not revoke it at the provider. Every GitHub Pages
site under the same account shares this browser storage, so publish only trusted pages there.

**Permissions and guardrails.** No action sends, publishes or deletes anything. The
peer policy is closed: the agents contact no other site. When another site loads this network, it gets no
actions, because none are shared yet. The agents' instructions are public, in `public/cyber_monitor.hocon`.

**Human in the loop.** The visitor. Answers can be wrong; the panel says to check the source links.

**Logs and monitoring.** The panel's *Developer* button shows each step. The project keeps no chat logs.

**Failure modes.** If the assistant cannot start, the panel says so and the dashboard still works. Unknown
places or sectors are refused with a reason instead of a zero.

**Changing it.** Edit `public/cyber_monitor.hocon` or `public/agent-manifest.json`, then rebuild the generated
files (`cyber_monitor.network.json`, `agent-mcp.json`, `.well-known/`, `bridge/`) with the command at the top of the
`.hocon` file. Run `npm test`. `public/runtime/` is copied unchanged from the [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) repository.

**Change history.**
- 2026-12-28: created.
- 2026-12-29: category words in a text search moved to their filter, newest files loaded on refresh.
- 2026-12-29: outage and other filters added, everyday words understood, map counts always current, resizable window.
