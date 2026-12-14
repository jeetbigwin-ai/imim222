from pathlib import Path
import json, subprocess, sys, tempfile, zipfile

ROOT = Path(__file__).resolve().parents[2]
validator = ROOT / 'scripts/validate_game_release.py'
official_sdk = (ROOT / 'packages/game-sdk/browser/bwin999-game-sdk.js').read_text(encoding='utf-8')
with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    good = root / 'good.zip'
    with zipfile.ZipFile(good, 'w') as z:
        z.writestr('manifest.json', json.dumps({'schemaVersion':1,'protocol':'bwin999-game-v1','loader':'DOWIN GAMING','capabilities':['balance','round','history','close'],'providerCode':'AURORA','multiplier':2500,'gameCode':'SLOT_01','version':'1.0.0','categoryCode':'slots','entrypoint':'index.html','math':'math.json','releaseReady':True,'releaseStatus':'RELEASE_READY'}))
        z.writestr('index.html', '<!doctype html><html><script src="bwin999-game-sdk.js"></script><script src="game.js"></script></html>')
        z.writestr('bwin999-game-sdk.js', official_sdk)
        z.writestr('math.json', '{"engine":"line-v1","symbols":["A"],"reels":[["A"],["A"],["A"]],"bets":[1],"rules":[{"id":"A3","type":"triple","symbol":"A","mult":2500}]}')
        z.writestr('game.js', 'window.gameBoot = true;')
    ok = subprocess.run([sys.executable, str(validator), str(good), str(root / 'out')], capture_output=True, text=True)
    assert ok.returncode == 0, ok.stderr or ok.stdout

    preview = root / 'preview.zip'
    with zipfile.ZipFile(preview, 'w') as z:
        z.writestr('manifest.json', json.dumps({'schemaVersion':1,'protocol':'bwin999-game-v1','loader':'DOWIN GAMING','capabilities':['balance','round','history','close'],'providerCode':'AURORA','multiplier':2500,'gameCode':'DOWIN_LION_DANCE','version':'1.0.0','categoryCode':'slots','entrypoint':'index.html','math':'math.json','templateOnly':True,'releaseReady':False,'releaseStatus':'UNPUBLISHED_PREVIEW'}))
        z.writestr('index.html', '<!doctype html><html><script src="bwin999-game-sdk.js"></script><script src="game.js"></script></html>')
        z.writestr('bwin999-game-sdk.js', official_sdk)
        z.writestr('math.json', '{"engine":"line-v1","symbols":["A"],"reels":[["A"],["A"],["A"]],"bets":[1],"rules":[{"id":"A3","type":"triple","symbol":"A","mult":2500}]}')
        z.writestr('game.js', 'window.gameBoot = true;')
    preview_result = subprocess.run([sys.executable, str(validator), str(preview), str(root / 'preview-out')], capture_output=True, text=True)
    assert preview_result.returncode != 0 and 'TEMPLATE_PACKAGE_NOT_PUBLISHABLE' in (preview_result.stderr + preview_result.stdout)

    bad = root / 'bad.zip'
    with zipfile.ZipFile(bad, 'w') as z:
        z.writestr('manifest.json', json.dumps({'schemaVersion':1,'protocol':'bwin999-game-v1','loader':'DOWIN GAMING','capabilities':['balance','round','history','close'],'providerCode':'AURORA','multiplier':2500,'gameCode':'SLOT_02','version':'1.0.0','categoryCode':'slots','entrypoint':'index.html','math':'math.json','releaseReady':True,'releaseStatus':'RELEASE_READY'}))
        z.writestr('index.html', '<html><script src="bwin999-game-sdk.js"></script><script src="game.js"></script></html>')
        z.writestr('bwin999-game-sdk.js', official_sdk)
        z.writestr('math.json', '{"engine":"line-v1","symbols":["A"],"reels":[["A"],["A"],["A"]],"bets":[1],"rules":[{"id":"A3","type":"triple","symbol":"A","mult":2500}]}')
        z.writestr('game.js', "eval('steal token')")
    failed = subprocess.run([sys.executable, str(validator), str(bad), str(root / 'bad-out')], capture_output=True, text=True)
    assert failed.returncode != 0 and 'UNSAFE_SOURCE_PATTERN' in (failed.stderr + failed.stdout)

    inline = root / 'inline.zip'
    with zipfile.ZipFile(inline, 'w') as z:
        z.writestr('manifest.json', json.dumps({'schemaVersion':1,'protocol':'bwin999-game-v1','loader':'DOWIN GAMING','capabilities':['balance','round','history','close'],'providerCode':'AURORA','multiplier':2500,'gameCode':'SLOT_03','version':'1.0.0','categoryCode':'slots','entrypoint':'index.html','math':'math.json','releaseReady':True,'releaseStatus':'RELEASE_READY'}))
        z.writestr('index.html', '<html><script src="bwin999-game-sdk.js"></script><script>window.boot=true</script></html>')
        z.writestr('bwin999-game-sdk.js', official_sdk)
        z.writestr('math.json', '{"engine":"line-v1","symbols":["A"],"reels":[["A"],["A"],["A"]],"bets":[1],"rules":[{"id":"A3","type":"triple","symbol":"A","mult":2500}]}')
    inline_result = subprocess.run([sys.executable, str(validator), str(inline), str(root / 'inline-out')], capture_output=True, text=True)
    assert inline_result.returncode != 0 and 'UNSAFE_SOURCE_PATTERN' in (inline_result.stderr + inline_result.stdout)


# Super Bull is migrated to the same V10.3 browser SDK and manifest protocol as generated game packages.
super_manifest = json.loads((ROOT / 'games/super-bull/manifest.json').read_text(encoding='utf-8'))
assert super_manifest['protocol'] == 'bwin999-game-v1' and super_manifest['providerCode'] == 'DOWIN_GAMING'
assert super_manifest['multiplier'] is None and super_manifest['selfOwned'] is False
assert all(x in super_manifest['capabilities'] for x in ('balance','round','history','close'))
assert 'bwin999-game-sdk.js' in (ROOT / 'games/super-bull/index.html').read_text(encoding='utf-8')
assert 'window.BWIN999GameSDK.connect()' in (ROOT / 'games/super-bull/game.js').read_text(encoding='utf-8')
assert 'BWIN999_GAME_REQUEST' not in (ROOT / 'games/super-bull/game.js').read_text(encoding='utf-8')

sdk = (ROOT / 'packages/game-sdk/src/index.ts').read_text(encoding='utf-8')
assert 'sessionToken' not in sdk and 'userBearerToken' not in sdk
print('PASS: V10.3 protocol game ZIP accepted, eval/inline-script ZIPs rejected, game SDK contains no user/game bearer token')
