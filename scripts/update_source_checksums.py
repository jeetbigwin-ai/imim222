#!/usr/bin/env python3
"""Regenerate the deterministic SHA-256 manifest for the CHANAD 1.4 source tree."""
from pathlib import Path
import hashlib
ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "SOURCE_SHA256SUMS.txt"
rows = []
for path in sorted(p for p in ROOT.rglob("*") if p.is_file() and p != MANIFEST and ".git" not in p.parts and "node_modules" not in p.parts):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    rows.append(f"{digest}  ./{path.relative_to(ROOT).as_posix()}")
MANIFEST.write_text("\n".join(rows) + "\n", encoding="utf-8")
print(f"Wrote {len(rows)} SHA-256 entries to {MANIFEST.name}")
