"""Turn the agents' run log (data/agent-log.md) into public/data/agents.json for the
"Agents at work" pop-up. Log lines look like: `2026-12-21 19:25 validator: checked 3 ...`.
The daily live job's own run is added as an entry too."""
import json, re, sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
log = []
p = ROOT / "data/agent-log.md"
if p.exists():
    for line in p.read_text(encoding="utf-8").splitlines():
        m = re.match(r"(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\s+([\w -]+?):\s*(.*)", line.strip())
        if m:
            log.append({"time": m.group(1), "agent": m.group(2).strip().capitalize(), "text": m.group(3)})
live = ROOT / "data/live.json"
if live.exists() and len(sys.argv) > 1 and sys.argv[1] == "--live-run":
    built = ROOT / "public/data/incidents.json"  # live rows still shown, without those a checked row has replaced
    n = sum(i["live"] for i in json.loads(built.read_text())) if built.exists() else len(json.loads(live.read_text()))
    log.append({"time": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"), "agent": "Live feed job",
                "text": f"read the RSS feed and redeployed; {n} live incidents on the site"})
log.sort(key=lambda r: r["time"], reverse=True)
(ROOT / "public/data").mkdir(parents=True, exist_ok=True)
(ROOT / "public/data/agents.json").write_text(json.dumps({"log": log[:200]}, ensure_ascii=False))
print(len(log), "log entries")
