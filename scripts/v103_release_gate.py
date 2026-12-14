#!/usr/bin/env python3
"""Static preflight for the BWIN999 V9 single-Worker source release."""
from pathlib import Path
import json, re, sys

ROOT = Path(__file__).resolve().parents[1]
errors: list[str] = []
required = [
    'package.json', 'README.md', 'VERSION', '.env.example', 'docs/V10_STATUS.md', 'docs/V10_2_STATUS.md', 'docs/V10_3_STATUS.md', 'worker/migrations/0031_v103_game_catalog.sql', 'packages/game-sdk/browser/bwin999-game-sdk.js', 'games/template-slot-v1/manifest.json',
    'apps/web/index.html', 'apps/web/src/App.tsx', 'apps/web/src/styles/tokens.css',
    'worker/wrangler.toml', 'worker/src/index.ts',
    'worker/src/services/authService.ts', 'worker/src/services/ledgerService.ts',
    'worker/src/services/gameRuntimeService.ts', 'worker/src/bot/telegramBotService.ts',
    'worker/migrations/0019_v7_super_bull.sql',
    'worker/migrations/0020_v9_rescue_wheel_vip_adminpw.sql',
    'worker/migrations/0021_v9_visual_asset_refresh.sql',
    'worker/migrations/0022_v91_game_presentation.sql',
    'worker/migrations/0023_v91_favorites.sql', 'worker/migrations/0025_v10_payment_limits.sql', 'worker/migrations/0026_v10_game_packages_referral.sql', 'worker/migrations/0027_login_popup_announcement.sql', 'worker/migrations/0028_v102_registration_email.sql', 'worker/migrations/0029_v102_rebate_claims.sql', 'worker/migrations/0030_v102_game_categories.sql',
    'apps/web/public/assets/banners/banner-vip.svg',
    'apps/web/public/assets/vip/vip-00.svg',
    'apps/web/public/assets/avatars/avatar-08.svg',
    'games/super-bull/manifest.json', 'games/super-bull/math.json',
    'games/super-bull/index.html', 'games/super-bull/game.js',
    'packages/game-sdk/src/index.ts', 'packages/dowin-engine/src/engine.js',
]
for name in required:
    if not (ROOT / name).is_file(): errors.append(f'MISSING_REQUIRED_SOURCE: {name}')

try:
    package = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
    if package.get('version') != '10.3.0': errors.append('ROOT_VERSION_NOT_10_3_0')
    for workspace in ('apps/web/package.json', 'worker/package.json', 'packages/shared/package.json', 'packages/game-sdk/package.json', 'packages/dowin-engine/package.json'):
        if json.loads((ROOT / workspace).read_text(encoding='utf-8')).get('version') != '10.3.0':
            errors.append(f'WORKSPACE_VERSION_NOT_10_3_0: {workspace}')
except Exception as exc:
    errors.append(f'PACKAGE_METADATA_INVALID: {exc}')

wrangler = (ROOT / 'worker/wrangler.toml').read_text(encoding='utf-8') if (ROOT / 'worker/wrangler.toml').exists() else ''
if re.search(r'^database_name\s*=\s*"([^"]+)"', wrangler, re.M) is None or re.search(r'^database_name\s*=\s*"([^"]+)"', wrangler, re.M).group(1) != 'bwin999': errors.append('D1_DATABASE_NAME_MUST_MATCH_DEPLOYMENT_DOCS')
if len(re.findall(r'^main\s*=', wrangler, re.M)) != 1: errors.append('EXPECTED_ONE_WORKER_ENTRYPOINT')
if len(re.findall(r'^\[\[d1_databases\]\]', wrangler, re.M)) != 1: errors.append('EXPECTED_ONE_D1_DATABASE')
if re.search(r'\bR2Bucket\b|^\[\[r2_buckets\]\]', wrangler, re.M): errors.append('R2_BINDING_FORBIDDEN')
for key in ('ENABLE_REAL_PAYMENTS', 'ENABLE_REAL_GAME_SETTLEMENT'):
    # V10: real settlement is ON by default; the kill switch must still exist in code (checked below) and can be set to "false" in the dashboard.
    if not re.search(rf'^{key}\s*=\s*"true"$', wrangler, re.M): errors.append(f'{key}_MUST_BE_TRUE_IN_V10')

manifest_path = ROOT / 'games/super-bull/manifest.json'
math_path = ROOT / 'games/super-bull/math.json'
if manifest_path.exists():
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    if manifest.get('gameCode') != 'SUPER_BULL': errors.append('SUPER_BULL_GAME_CODE_MISMATCH')
if math_path.exists():
    math_cfg = json.loads(math_path.read_text(encoding='utf-8'))
    if math_cfg.get('engine') != 'line-v1': errors.append('SUPER_BULL_ENGINE_MISMATCH')

worker = (ROOT / 'worker/src/index.ts').read_text(encoding='utf-8') if (ROOT / 'worker/src/index.ts').exists() else ''
if "ENABLE_REAL_PAYMENTS !== 'true'" not in worker: errors.append('PAYMENT_KILL_SWITCH_MISSING')
if "ENABLE_REAL_GAME_SETTLEMENT !== 'true'" not in worker: errors.append('GAME_KILL_SWITCH_MISSING')
if 'handleBotMessage' not in worker: errors.append('TELEGRAM_TEXT_COMMAND_ROUTER_MISSING')
if 'USERNAME_OR_PASSWORD_POLICY_FAILED' not in worker: errors.append('V10_2_REGISTRATION_POLICY_MISSING')
if 'INVALID_OR_UNSUPPORTED_EMAIL' not in worker: errors.append('V10_2_EMAIL_VALIDATION_MISSING')
if 'const captchaRequired = Number(registrationAttempts?.total || 0) >= 2' not in worker: errors.append('V10_2_RISK_TRIGGERED_CAPTCHA_MISSING')
if "'fishing','sports','baccarat'" not in worker: errors.append('V10_2_GAME_CATEGORY_SUPPORT_MISSING')

# V10.3 catalogue and SDK contract checks.
if 'game_providers' not in (ROOT / 'worker/migrations/0031_v103_game_catalog.sql').read_text(encoding='utf-8'): errors.append('V10_3_PROVIDER_SCHEMA_MISSING')
if 'BWIN999_GAME_PROTOCOL' not in (ROOT / 'packages/game-sdk/src/index.ts').read_text(encoding='utf-8'): errors.append('V10_3_TYPED_SDK_PROTOCOL_MISSING')
if 'GAME_PROTOCOL_UNSUPPORTED' not in (ROOT / 'worker/src/services/gamePackageService.ts').read_text(encoding='utf-8'): errors.append('V10_3_UPLOAD_PROTOCOL_VALIDATION_MISSING')
if 'GAME_PROTOCOL_UNSUPPORTED' not in (ROOT / 'scripts/validate_game_release.py').read_text(encoding='utf-8'): errors.append('V10_3_LOCAL_VALIDATOR_PROTOCOL_MISSING')
if 'homePopularGames' not in (ROOT / 'apps/web/src/App.tsx').read_text(encoding='utf-8'): errors.append('V10_3_HOME_POPULAR_GAMES_MISSING')

for asset in (
    'guardian-lion.webp','neon-dragon.webp','phoenix-blossom.webp','ocean-treasure.webp','moon-princess.webp',
    'jungle-tiger.webp','royal-vault.webp','cosmic-orbit.webp','fortune-koi.webp','golden-bull.webp'
):
    if not (ROOT / 'apps/web/public/assets/generated/games' / asset).is_file(): errors.append(f'MISSING_V9_GAME_ART: {asset}')

if errors:
    print('BWIN999 V10.3 STATIC PREFLIGHT: BLOCKED')
    print('\n'.join(f'- {item}' for item in errors))
    sys.exit(1)
print('BWIN999 V10.3 STATIC PREFLIGHT: PASS (static checks only; not production approval)')
