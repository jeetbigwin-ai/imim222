#!/bin/sh
# Usage: scripts/pack-game.sh games/super-bull
set -eu
d=${1:?Usage: scripts/pack-game.sh <game-directory>}
[ -d "$d" ] || { echo "ERROR: game directory not found: $d" >&2; exit 2; }
command -v zip >/dev/null 2>&1 || { echo "ERROR: zip command is required" >&2; exit 2; }
[ -f packages/game-sdk/browser/bwin999-game-sdk.js ] || { echo "ERROR: canonical browser SDK missing" >&2; exit 2; }
cp packages/game-sdk/browser/bwin999-game-sdk.js "$d/bwin999-game-sdk.js"
code=$(basename "$d")
python3 - "$d" <<'PYCODE'
import json,pathlib,sys
p=pathlib.Path(sys.argv[1]); f=p/'manifest.json'
if not f.is_file(): raise SystemExit('ERROR: manifest.json missing')
m=json.loads(f.read_text(encoding='utf-8')); entry=m.get('entry') or m.get('entrypoint')
if not isinstance(entry,str) or not entry or '..' in pathlib.PurePosixPath(entry).parts or entry.startswith('/'): raise SystemExit('ERROR: unsafe entrypoint')
if not (p/entry).is_file(): raise SystemExit(f'ERROR: entrypoint missing: {entry}')
if m.get('loader')!='DOWIN GAMING': raise SystemExit('ERROR: loader must be DOWIN GAMING')
if m.get('templateOnly') is True: raise SystemExit('ERROR: template package must be completed before packing')
if m.get('schemaVersion')!=1 or m.get('protocol')!='bwin999-game-v1': raise SystemExit('ERROR: unsupported BWIN999 game protocol')
if not all(x in m.get('capabilities',[]) for x in ('balance','round','history','close')): raise SystemExit('ERROR: manifest capabilities incomplete')
if m.get('categoryCode')=='slots' and m.get('multiplier') is not None and (not isinstance(m.get('multiplier'),int) or not 1000<=m['multiplier']<=10000): raise SystemExit('ERROR: slot multiplier must be integer 1000..10000')
PYCODE
mkdir -p dist; tmp="dist/.${code}.zip.tmp"; rm -f "$tmp" "dist/$code.zip"
(cd "$d" && zip -X -qr "../../$tmp" .)
mv "$tmp" "dist/$code.zip"; echo "dist/$code.zip"
