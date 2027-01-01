"""Optional, read-only local package consistency checker; Python 3, no dependencies.

Run from the repository root:
    python launch/qa/check_local_files.py .
No file is edited, copied, deleted, uploaded, or executed.
A mismatch can be an intentional local edit. Do not restore files blindly.
"""
import argparse
import hashlib
import json
from pathlib import Path

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", nargs="?", default=".", type=Path)
    args = parser.parse_args()
    root = args.root.resolve()
    inventory = json.loads(Path(__file__).with_name("PACKAGE-INVENTORY.json").read_text(encoding="utf-8"))
    missing = changed = matched = 0
    for name, meta in sorted(inventory["files"].items()):
        path = root / name
        if not path.is_file() and name in {"js/phase6-brl-workspace.js", "css/phase6-brl.css"}:
            print("RETIRED ", name)
            continue
        if not path.is_file():
            missing += 1
            print("MISSING ", name, "| expected from", meta["package"])
        elif hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]:
            changed += 1
            print("REVIEW  ", name, "| differs from", meta["package"])
        else:
            matched += 1
            print("MATCH   ", name)
    nav = root / "js/site-navigation.js"
    cutoff_warning = False
    if nav.is_file():
        code = nav.read_text(encoding="utf-8", errors="replace")
        if any(token in code.lower() for token in ("brl-retired", "brlretired", "brl-scoreleader.html", "brl-my-stats.html", "baddie reading league")):
            cutoff_warning = True
            print("REVIEW: Retired competition navigation is still active.")
    print(f"Matched {matched}, missing {missing}, changed {changed}.")
    print("File consistency only; this does not validate functionality, authorization, SQL, or launch readiness.")
    print("Review intentional edits; do not overwrite them based solely on hashes.")
    return 1 if missing or changed or cutoff_warning else 0

if __name__ == "__main__":
    raise SystemExit(main())
