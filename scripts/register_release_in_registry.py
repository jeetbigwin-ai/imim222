#!/usr/bin/env python3
import json, os
from pathlib import Path
meta=json.loads(Path('/tmp/validated-game.json').read_text(encoding='utf-8'))
entry={
  'gameCode':meta['gameCode'],
  'categoryCode':meta['categoryCode'],
  'version':meta['version'],
  'entrypoint':meta['entrypoint'],
  'sha256':meta['sha256'],
  'releaseTag':os.environ['RELEASE_TAG'],
  'assetName':os.environ['ASSET_NAME'],
  'releaseUrl':os.environ['RELEASE_URL']
}
p=Path('game-releases.json')
data=json.loads(p.read_text(encoding='utf-8'))
games=[g for g in data.get('games',[]) if g.get('gameCode') != entry['gameCode']]
games.append(entry)
games.sort(key=lambda x:x['gameCode'])
data={'schemaVersion':1,'games':games}
p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(entry,ensure_ascii=False))
