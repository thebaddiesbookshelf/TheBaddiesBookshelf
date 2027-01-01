"""Check the website retirement without touching any database or member records."""
from pathlib import Path
import re
root = Path(__file__).resolve().parents[2]
redirects = {
    "brl-admin.html": "admin.html",
    "brl-my-stats.html": "member.html",
    "brl-reading-reports.html": "activity-hub.html",
    "brl-scoreleader.html": "activity-hub.html",
    "legacy-archive.html": "member.html",
}
for name, dest in redirects.items():
    content = (root / name).read_text(encoding="utf-8")
    assert f'content="0;url={dest}"' in content, name
    assert f"location.replace('{dest}')" in content, name
    assert "tbb_brl_" not in content and "db.rpc" not in content, name
for name in ("css/phase6-brl.css", "js/phase6-brl-workspace.js"):
    assert not (root / name).exists(), name
markers = re.compile(r"baddie reading league|fred['’]?s mission control|\bbrl[-_a-z]|tbb_brl_|legacy-archive\.html|reading case ?file|live scoreleader|vanity-league", re.I)
for path in list(root.glob("*.html")) + list((root/"js").glob("*.js")) + list((root/"css").glob("*.css")):
    assert not markers.search(path.read_text(encoding="utf-8")), f"Retired feature reference in {path.name}"
workspace = (root / "js/workspaces.js").read_text(encoding="utf-8")
for active in ("#activitiesStudio", "#activityLaunchDesk", "#eventStudio", "#challengeDesignStudio", "#roleDesk", "#staffDesk", "My Bookshelf", "My Archives", "Activity Hub"):
    assert active in workspace, active
hub = (root / "js/phase09f-hub.js").read_text(encoding="utf-8")
assert "Pokémon: The Baddie League" in hub
assert "annual-tracker.html" in hub and "january-bingo-preview.html" in hub
print("PASS: Former league and HQ controls removed; all five old URLs redirect; active activities, Vanity, and HQ controls remain.")
