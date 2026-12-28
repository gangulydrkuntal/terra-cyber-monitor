# Ask the monitor

**Purpose.** Let visitors ask about the data in plain words and set up the map by asking. The network
is published as files on the site, so other sites that use the same runtime can find and load it.

**Trigger and schedule.** A visitor opens the panel and sends a message. Nothing runs on a schedule or
after the tab closes.

**Inputs.** The visitor's message, and the incidents and model the page has already loaded.

**Steps.**
1. `monitor_guide` answers questions about incidents, counts and the 30-day chance for a place or sector, and changes
   the map when asked. It calls the actions it needs together, so a question takes fewer calls to the AI provider.
2. For hot spots and how far to trust a prediction it asks `risk_analyst`, which reads the model, its backtest
   and the data's caveats.
3. Both use the page's own operations in `public/assistant/site-actions.js`.

| Action | Effect |
|---|---|
| `get_monitor_state`, `search_incidents`, `count_incidents`, `get_predictions`, `get_hot_spots` | Read only |
| `set_map_view`, `show_incident` | Change this visitor's view; the page's own controls undo it |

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
- 2026-12-29: `monitor_guide` reads predictions itself, for fewer calls to the AI provider; clearer waiting label.
