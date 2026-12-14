#!/usr/bin/env python3
from pathlib import Path
import json, sys

ROOT = Path(__file__).resolve().parents[1]
errors = []
expected = "1.5.2"
for name in ["package.json", "apps/web/package.json", "worker/package.json", "packages/shared/package.json", "packages/game-sdk/package.json", "packages/dowin-engine/package.json"]:
    try:
        if json.loads((ROOT/name).read_text()).get("version") != expected:
            errors.append(f"VERSION_MISMATCH:{name}")
    except Exception as exc:
        errors.append(f"INVALID_JSON:{name}:{exc}")
if (ROOT/"VERSION").read_text().strip() != expected:
    errors.append("VERSION_FILE_MISMATCH")
game_js = (ROOT/"apps/web/public/games/super-bull/game.js").read_text()
game_html = (ROOT/"apps/web/public/games/super-bull/index.html").read_text()
game_css = (ROOT/"apps/web/public/games/super-bull/game.css").read_text()
host = (ROOT/"apps/web/src/components/GameFrameModal.tsx").read_text()
guide = ROOT/"docs/CHANAD_1.5.2_GAME_INTERFACE_DEVELOPMENT_GUIDE.md"
release = ROOT/"docs/CHANAD_1.5.2_RELEASE_NOTES.md"
checks = {
 "win_values_without_currency": "winMoney" in game_js and "countUp($('win-amt'), pay" in game_js,
 "currency_on_balance": "$('balance').textContent = money(S.balance)" in game_js,
 "no_repetitive_tick_timer": "setInterval(() => tone(260" not in game_js,
 "game_exit_confirmation": "BWIN999_GAME_CLOSE" in game_js and "confirmExit" in host,
 "spin_idle_animation": "@keyframes spinIdle" in game_css,
 "symbol_win_animation": "@keyframes winpop" in game_css and ".cell.win" in game_css,
 "host_exit_confirmation": "confirmExit" in host and "alertdialog" in host,
 "api_guide": guide.is_file(),
 "release_notes": release.is_file(),
}
for key, ok in checks.items():
    if not ok: errors.append("CHECK_FAILED:"+key)
if errors:
    print("CHANAD 1.5.2 SOURCE CHECK: BLOCKED")
    print("\n".join("- "+e for e in errors))
    sys.exit(1)
print("CHANAD 1.5.2 SOURCE CHECK: PASS")
print("\n".join("PASS: "+k for k in checks))
print("NOTE: Static source check only; not a production build, live-payment certification or deployment approval.")
