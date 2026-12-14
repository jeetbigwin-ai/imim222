#!/usr/bin/env python3
"""Validate and safely unpack a BWIN999 browser-game release ZIP."""
import hashlib, json, os, re, shutil, sys, zipfile
from pathlib import Path, PurePosixPath

if len(sys.argv) != 3:
    raise SystemExit('usage: validate_game_release.py ZIP_PATH DEST_ROOT')
zip_path = Path(sys.argv[1])
dest_root = Path(sys.argv[2]).resolve()
MAX_ZIP = 15 * 1024 * 1024
MAX_UNCOMPRESSED = 12 * 1024 * 1024
MAX_FILES = 400
MAX_FILE = 1_800_000
OFFICIAL_GAME_SDK_SHA256 = '0cfc7ac4164dbe41ff2977dab27fbb968b1f15c10102735a1bc81b8ad2c3a2c3'
ALLOWED_EXT = {"html","js","mjs","css","json","svg","png","jpg","jpeg","webp","gif","avif","ico","woff","woff2","ttf","otf","mp3","ogg","wav","m4a","txt","md"}
if not zip_path.is_file() or zip_path.stat().st_size > MAX_ZIP:
    raise SystemExit('ZIP_MISSING_OR_OVER_15MB')
with zipfile.ZipFile(zip_path) as z:
    infos = z.infolist()
    if len(infos) > MAX_FILES:
        raise SystemExit('TOO_MANY_FILES')
    if sum(i.file_size for i in infos) > MAX_UNCOMPRESSED:
        raise SystemExit('UNCOMPRESSED_SIZE_LIMIT_EXCEEDED')
    if any(i.file_size > MAX_FILE for i in infos):
        raise SystemExit('SINGLE_FILE_SIZE_LIMIT_EXCEEDED')
    for info in infos:
        name = info.filename.replace('\\', '/')
        path = PurePosixPath(name)
        if path.is_absolute() or '..' in path.parts or not name or name.startswith('/') or not re.fullmatch(r'[A-Za-z0-9._\-/ ]+', name):
            raise SystemExit(f'UNSAFE_ZIP_PATH:{name}')
        if not info.is_dir() and path.suffix.lower().lstrip('.') not in ALLOWED_EXT:
            raise SystemExit(f'FILE_TYPE_NOT_ALLOWED:{name}')
        # Disallow Unix symlinks in archives.
        mode = (info.external_attr >> 16) & 0o170000
        if mode == 0o120000:
            raise SystemExit(f'SYMLINK_NOT_ALLOWED:{name}')
    # Heuristic source scan. This blocks common secret/token theft patterns;
    # it is not a substitute for code review or origin isolation.
    forbidden = [
        re.compile(rb'-----BEGIN (?:RSA |EC )?PRIVATE KEY-----', re.I),
        re.compile(rb'\b(?:TELEGRAM_BOT_TOKEN|ADMIN_INIT_TOKEN|ADMIN_API_KEY|CLOUDFLARE_API_TOKEN)\b'),
        re.compile(rb'gbwin22_(?:user|admin)_token_v2', re.I),
        re.compile(rb'document\s*\.\s*cookie', re.I),
        re.compile(rb'\beval\s*\(', re.I),
        re.compile(rb'new\s+Function\s*\(', re.I),
        re.compile(rb'\bXMLHttpRequest\b|\bnew\s+WebSocket\b|\bnavigator\s*\.\s*sendBeacon\s*\(', re.I),
        re.compile(rb'\bfetch\s*\(\s*[\"\']https?://', re.I),
        re.compile(rb'\bwindow\s*\.\s*top\b|\btop\s*\.\s*location\b|\bparent\s*\.\s*location\b', re.I),
        re.compile(rb'\blocalStorage\s*\.\s*(?:getItem|setItem)\s*\(\s*[\"\'](?:bwin|gbwin)', re.I),
        re.compile(rb'<script\b(?![^>]*\bsrc\s*=)(?![^>]*type\s*=\s*[\"\']application/json[\"\'])[^>]*>', re.I),
    ]
    for info in infos:
        if info.is_dir() or Path(info.filename).suffix.lower() not in ('.js','.mjs','.cjs','.html','.json','.css'):
            continue
        content = z.read(info)
        if len(content) > 5 * 1024 * 1024:
            raise SystemExit(f'SOURCE_FILE_TOO_LARGE_FOR_SCAN:{info.filename}')
        for pattern in forbidden:
            if pattern.search(content):
                raise SystemExit(f'UNSAFE_SOURCE_PATTERN:{info.filename}:{pattern.pattern.decode("ascii","ignore")}')
        if Path(info.filename).suffix.lower() == '.html':
            html = content.decode('utf-8', errors='replace')
            if re.search(r'\son[a-z]{3,20}\s*=\s*[\"\']', html, re.I): raise SystemExit(f'INLINE_EVENT_HANDLER_NOT_ALLOWED:{info.filename}')
            if re.search(r'<(?:iframe|object|embed|form)\b', html, re.I): raise SystemExit(f'HTML_ELEMENT_NOT_ALLOWED:{info.filename}')
            if re.search(r'(?:src|href)\s*=\s*[\"\']https?://', html, re.I): raise SystemExit(f'EXTERNAL_RESOURCE_NOT_ALLOWED:{info.filename}')
        if Path(info.filename).suffix.lower() == '.css' and re.search(rb'url\(\s*[\"\']?https?://', content, re.I): raise SystemExit(f'EXTERNAL_RESOURCE_NOT_ALLOWED:{info.filename}')
    manifest_info = next((i for i in infos if i.filename in ('manifest.json', './manifest.json')), None)
    if not manifest_info:
        raise SystemExit('MANIFEST_JSON_REQUIRED_AT_ZIP_ROOT')
    manifest = json.loads(z.read(manifest_info).decode('utf-8'))
    game_code = str(manifest.get('gameCode', ''))
    version = str(manifest.get('version', ''))
    category = str(manifest.get('categoryCode', ''))
    entrypoint = str(manifest.get('entrypoint', ''))
    if not re.fullmatch(r'[A-Z0-9_]{2,32}', game_code): raise SystemExit('INVALID_GAME_CODE')
    if not re.fullmatch(r'\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?', version): raise SystemExit('INVALID_SEMVER')
    if category not in ('slots', '3d_lottery', 'fishing', 'sports', 'baccarat'): raise SystemExit('INVALID_CATEGORY_CODE')
    if manifest.get('schemaVersion') != 1 or manifest.get('protocol') != 'bwin999-game-v1': raise SystemExit('GAME_PROTOCOL_UNSUPPORTED')
    if manifest.get('loader') != 'DOWIN GAMING': raise SystemExit('LOADER_MUST_BE_DOWIN_GAMING')
    if manifest.get('templateOnly') is True: raise SystemExit('TEMPLATE_PACKAGE_NOT_PUBLISHABLE')
    caps = manifest.get('capabilities', [])
    if not all(x in caps for x in ('balance','round','history','close')): raise SystemExit('GAME_CAPABILITIES_INCOMPLETE')
    multiplier_providers = {'AURORA','EMBER','MYTHIC','NEON'}
    no_multiplier_providers = {'WILD','DOWIN_GAMING'}
    supported_providers = multiplier_providers | no_multiplier_providers
    multiplier = manifest.get('multiplier')
    if category == 'slots':
        if manifest.get('selfOwned') is True: raise SystemExit('SLOT_MUST_HAVE_PROVIDER')
        if manifest.get('providerCode') not in supported_providers: raise SystemExit('SLOT_PROVIDER_UNSUPPORTED')
        if manifest.get('providerCode') in multiplier_providers and (not isinstance(multiplier,int) or not 1000 <= multiplier <= 10000): raise SystemExit('INVALID_SLOT_MULTIPLIER')
        if manifest.get('providerCode') in no_multiplier_providers and multiplier is not None: raise SystemExit('PROVIDER_MULTIPLIER_MUST_BE_HIDDEN')
    if manifest.get('selfOwned') is True and manifest.get('providerCode'): raise SystemExit('SELF_OWNED_CANNOT_HAVE_PROVIDER')
    if category != 'slots' and manifest.get('selfOwned') is not True: raise SystemExit('NON_SLOT_MUST_BE_SELF_OWNED')
    if category != 'slots' and multiplier is not None: raise SystemExit('NON_SLOT_MULTIPLIER_NOT_ALLOWED')
    if manifest.get('math') != 'math.json': raise SystemExit('MATH_PATH_MUST_BE_STANDARD')
    ep = PurePosixPath(entrypoint)
    if ep.is_absolute() or '..' in ep.parts or not entrypoint.lower().endswith('.html'):
        raise SystemExit('INVALID_ENTRYPOINT_PATH')
    names = {i.filename.lstrip('./') for i in infos if not i.is_dir()}
    if entrypoint.lstrip('./') not in names: raise SystemExit('ENTRYPOINT_FILE_MISSING')
    if 'bwin999-game-sdk.js' not in names: raise SystemExit('OFFICIAL_GAME_SDK_REQUIRED')
    sdk_source = z.read(next(i for i in infos if i.filename.lstrip('./') == 'bwin999-game-sdk.js')).decode('utf-8', errors='replace')
    if 'BWIN999GameSDK' not in sdk_source or 'bwin999-game-v1' not in sdk_source or hashlib.sha256(sdk_source.encode('utf-8')).hexdigest() != OFFICIAL_GAME_SDK_SHA256: raise SystemExit('OFFICIAL_GAME_SDK_INVALID')
    if 'math.json' not in names: raise SystemExit('MATH_JSON_REQUIRED')
    cover = manifest.get('cover')
    if cover and (not isinstance(cover,str) or cover not in names): raise SystemExit('COVER_FILE_MISSING')
    math_cfg = json.loads(z.read(next(i for i in infos if i.filename.lstrip('./') == 'math.json')).decode('utf-8'))
    if math_cfg.get('engine') != 'line-v1': raise SystemExit('UNSUPPORTED_GAME_MATH_ENGINE')
    if category == 'slots' and manifest.get('providerCode') in {'AURORA','EMBER','MYTHIC','NEON'}:
        max_rule = max((float(rule.get('mult', 0)) for rule in math_cfg.get('rules', [])), default=0)
        if max_rule != float(manifest['multiplier']): raise SystemExit('MANIFEST_MULTIPLIER_MATH_MISMATCH')
    entry_html = z.read(next(i for i in infos if i.filename.lstrip('./') == entrypoint.lstrip('./'))).decode('utf-8', errors='replace')
    if not re.search(r"<script[^>]+src=[\"\'][^\"\']*bwin999-game-sdk\.js[\"\']", entry_html, re.I): raise SystemExit('OFFICIAL_GAME_SDK_NOT_LOADED')
    target = (dest_root / game_code / version).resolve()
    if dest_root not in target.parents: raise SystemExit('DESTINATION_ESCAPE')
    if target.exists(): shutil.rmtree(target)
    target.mkdir(parents=True, exist_ok=True)
    for info in infos:
        if info.is_dir(): continue
        relative = Path(*PurePosixPath(info.filename.replace('\\','/')).parts)
        out = (target / relative).resolve()
        if target not in out.parents and out != target: raise SystemExit('EXTRACTION_PATH_ESCAPE')
        out.parent.mkdir(parents=True, exist_ok=True)
        with z.open(info) as src, out.open('wb') as dst: shutil.copyfileobj(src, dst)
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    print(json.dumps({'gameCode':game_code,'version':version,'categoryCode':category,'entrypoint':entrypoint,'sha256':digest,'target':str(target)}, ensure_ascii=False))
