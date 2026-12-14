#!/usr/bin/env python3
"""Fetch and safely extract the current release of each game into Worker static assets."""
import hashlib, json, os, subprocess, sys
from pathlib import Path
registry=json.loads(Path('game-releases.json').read_text(encoding='utf-8'))
Path('apps/web/public/games').mkdir(parents=True,exist_ok=True)
statements=[]
def q(s): return "'"+str(s).replace("'","''")+"'"
for item in registry.get('games',[]):
    tag=item['releaseTag']; asset=item['assetName']; code=item['gameCode']
    tmp=Path('/tmp/bwin-current-releases')/code
    tmp.mkdir(parents=True,exist_ok=True)
    subprocess.run(['gh','release','download',tag,'--pattern',asset,'--dir',str(tmp)],check=True,env=os.environ.copy())
    zips=list(tmp.glob('*.zip'))
    if len(zips)!=1: raise SystemExit(f'Expected exactly one archive for {code} at {tag}')
    proc=subprocess.run(['python3','scripts/validate_game_release.py',str(zips[0]),'apps/web/public/games'],check=True,text=True,capture_output=True)
    meta=json.loads(proc.stdout)
    for key in ('gameCode','categoryCode','version','entrypoint','sha256'):
        if str(meta[key]) != str(item[key]): raise SystemExit(f'Release registry mismatch for {code}: {key}')
    manifest=zipfile_manifest=None
    import zipfile
    with zipfile.ZipFile(zips[0]) as z: manifest=json.loads(z.read('manifest.json').decode('utf-8'))
    entry=f"/games/{code}/{item['version']}/{item['entrypoint']}"
    bundle=f"github-release:{tag}:{asset}:{item['sha256']}"
    manifest_json=json.dumps(manifest,ensure_ascii=False,separators=(',',':'))
    statements.append(f"UPDATE game_versions SET is_current=0 WHERE game_id=(SELECT id FROM games WHERE code={q(code)}) AND version<>{q(item['version'])};\n")
    # Publishing a binary must not change an operator's maintenance, enabled, visible, or listed switches.
    statements.append(f"UPDATE games SET version={q(item['version'])},entry_url={q(entry)},entrypoint_path={q(item['entrypoint'])},bundle_ref={q(bundle)},manifest_sha256={q(item['sha256'])},release_status='PUBLISHED',published_at=CURRENT_TIMESTAMP WHERE code={q(code)} AND category_code={q(item['categoryCode'])};\n")
    statements.append(f"INSERT OR IGNORE INTO game_versions (id,game_id,version,bundle_ref,checksum_sha256,is_current,uploaded_at,manifest_json,entrypoint_path,github_release_url) SELECT 'gver-'||lower(hex(randomblob(16))),id,{q(item['version'])},{q(bundle)},{q(item['sha256'])},1,CURRENT_TIMESTAMP,{q(manifest_json)},{q(item['entrypoint'])},{q(item['releaseUrl'])} FROM games WHERE code={q(code)} AND category_code={q(item['categoryCode'])};\n")
    statements.append(f"UPDATE game_versions SET is_current=1,bundle_ref={q(bundle)},checksum_sha256={q(item['sha256'])},manifest_json={q(manifest_json)},entrypoint_path={q(item['entrypoint'])},github_release_url={q(item['releaseUrl'])} WHERE game_id=(SELECT id FROM games WHERE code={q(code)} AND category_code={q(item['categoryCode'])}) AND version={q(item['version'])};\n")
Path('scripts/register_game_releases.sql').write_text(''.join(statements) if statements else 'SELECT 1;\n',encoding='utf-8')
print(f"Prepared {len(registry.get('games',[]))} current game releases")
