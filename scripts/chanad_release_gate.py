#!/usr/bin/env python3
"""Static preflight for the CHANAD 1.5 additive source release."""
from pathlib import Path
import json, re, sys

ROOT = Path(__file__).resolve().parents[1]
errors: list[str] = []
required = [
    'package.json', 'README.md', 'VERSION', '.env.example', 'docs/V10_STATUS.md', 'docs/V10_2_STATUS.md', 'docs/V10_3_STATUS.md', 'worker/migrations/0031_v103_game_catalog.sql', 'packages/game-sdk/browser/bwin999-game-sdk.js', 'games/template-slot-v1/manifest.json',
    'apps/web/index.html', 'apps/web/src/App.tsx', 'apps/web/src/styles/tokens.css',
    'worker/wrangler.toml', 'worker/src/index.ts',
    'worker/src/services/authService.ts', 'worker/src/services/ledgerService.ts',
    'worker/src/services/gameRuntimeService.ts', 'worker/src/services/telegramAuth.ts', 'worker/src/bot/telegramBotService.ts',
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
    'docs/CHANAD_1.1_GAME_INTERFACE_DEVELOPMENT_GUIDE.md', 'docs/CHANAD_THAIPAYBOT_API_CONTRACT_V1.md',
    'worker/migrations/0033_chanad_feedback_inbox.sql', 'worker/migrations/0034_chanad_v13_account_recovery_announcements.sql', 'worker/migrations/0035_chanad_telegram_auth_and_admin_two_factor.sql', 'worker/migrations/0036_chanad_thaipay_bot_config.sql', 'worker/migrations/0037_deposit_channel_configuration.sql', 'worker/migrations/0038_thaipay_maintenance_integration.sql', 'tests/integration/thaipay_maintenance_integration_check.py', 'tests/integration/deposit_channel_configuration_check.py', 'tests/unit/deposit_channel_configuration.test.mjs', 'docs/CHANAD_1.5_BUILD_STATUS.md', 'docs/CHANAD_1.5_ENGINEERING_NOTES.md', 'docs/CHANAD_1.5_RELEASE_MANIFEST.md', 'apps/web/public/assets/icons/thaiqr.png', 'apps/web/public/assets/icons/usdt.png', 'apps/web/public/assets/icons/thaipay.png', 'apps/web/public/assets/icons/hot-flame.png', 'apps/web/src/admin/Feedback.tsx',
    'apps/web/src/components/AccountRecoveryPage.tsx', 'apps/web/src/components/SecurityEmailCard.tsx', 'apps/web/src/components/LoginAnnouncementPopup.tsx', 'docs/CHANAD_1.3_ENGINEERING_NOTES.md', 'docs/CHANAD_1.3_RELEASE_MANIFEST.md', 'docs/CHANAD_1.4_ENGINEERING_NOTES.md', 'docs/CHANAD_1.4_RELEASE_MANIFEST.md', 'docs/CHANAD_1.4_BUILD_STATUS.md', 'scripts/chanad_deploy_preflight.py', 'scripts/chanad_release_gate.py', 'tests/unit/chanad_telegram_auth.test.mjs',
    'apps/web/public/assets/brand/chanad-c-orb.svg', 'apps/web/public/assets/backgrounds/chanad-beach-login.svg',
    'apps/web/public/assets/telegram/registration-success.png', 'apps/web/public/assets/telegram/channel-guide.png', 'apps/web/public/assets/telegram/vip-chat-guide.png', 'apps/web/public/assets/telegram/surprise-guide.png', 'apps/web/public/assets/telegram/security-guide.png',
    'apps/web/src/components/TelegramSecurityCard.tsx', 'apps/web/src/admin/sections3.tsx', 'apps/web/src/admin/AdminConsole.tsx', 'apps/web/index.html', 'tests/integration/chanad_telegram_auth_check.py',
]
for name in required:
    if not (ROOT / name).is_file(): errors.append(f'MISSING_REQUIRED_SOURCE: {name}')

try:
    package = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
    if package.get('version') != '1.5.2': errors.append('ROOT_VERSION_NOT_1_5_2')
    for workspace in ('apps/web/package.json', 'worker/package.json', 'packages/shared/package.json', 'packages/game-sdk/package.json', 'packages/dowin-engine/package.json'):
        if json.loads((ROOT / workspace).read_text(encoding='utf-8')).get('version') != '1.5.2':
            errors.append(f'WORKSPACE_VERSION_NOT_1_5_2: {workspace}')
except Exception as exc:
    errors.append(f'PACKAGE_METADATA_INVALID: {exc}')

wrangler = (ROOT / 'worker/wrangler.toml').read_text(encoding='utf-8') if (ROOT / 'worker/wrangler.toml').exists() else ''
if re.search(r'^database_name\s*=\s*"([^"]+)"', wrangler, re.M) is None or re.search(r'^database_name\s*=\s*"([^"]+)"', wrangler, re.M).group(1) != 'chanad-production': errors.append('D1_DATABASE_NAME_MUST_BE_NEW_CHANAD_PRODUCTION')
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
if '/api/public/feedback' not in worker or '/api/admin/feedback' not in worker: errors.append('CHANAD_1_3_FEEDBACK_API_MISSING')
if 'customer_feedback' not in (ROOT / 'worker/migrations/0033_chanad_feedback_inbox.sql').read_text(encoding='utf-8'): errors.append('CHANAD_1_3_FEEDBACK_MIGRATION_MISSING')
if 'authSubmitting' not in (ROOT / 'apps/web/src/App.tsx').read_text(encoding='utf-8'): errors.append('CHANAD_1_3_AUTH_FULLSCREEN_LOADING_MISSING')
app_source = (ROOT / 'apps/web/src/App.tsx').read_text(encoding='utf-8')
if 'className="app-header"' not in app_source: errors.append('CHANAD_1_3_AUTH_HEADER_HIDE_HOOK_MISSING')
if 'visibilitychange' not in app_source or 'pageshow' not in app_source: errors.append('CHANAD_1_3_RESUME_REFRESH_MISSING')
if 'chanad-wallet-pending' not in app_source or 'frozenBalance' not in app_source: errors.append('CHANAD_1_3_WALLET_PENDING_FUNDS_UI_MISSING')
if 'customer_feedback_rate_limits' not in worker: errors.append('CHANAD_1_3_FEEDBACK_RATE_LIMIT_MISSING')
if (ROOT / 'apps/web/public/assets/brand/chanad-ca.svg').exists(): errors.append('OBSOLETE_TWO_LETTER_BRAND_ASSET_PRESENT')

for asset in (
    'guardian-lion.webp','neon-dragon.webp','phoenix-blossom.webp','ocean-treasure.webp','moon-princess.webp',
    'jungle-tiger.webp','royal-vault.webp','cosmic-orbit.webp','fortune-koi.webp','golden-bull.webp'
):
    if not (ROOT / 'apps/web/public/assets/generated/games' / asset).is_file(): errors.append(f'MISSING_V9_GAME_ART: {asset}')

if 'account_recovery_challenges' not in (ROOT / 'worker/migrations/0034_chanad_v13_account_recovery_announcements.sql').read_text(encoding='utf-8'): errors.append('CHANAD_1_3_RECOVERY_SCHEMA_MISSING')
if '/api/auth/recovery/verify-trade-password' not in worker or '/api/auth/recovery/reset-password' not in worker: errors.append('CHANAD_1_3_RECOVERY_STEPS_MISSING')
if 'AES-GCM' not in worker or 'EMAIL_ENCRYPTION_KEY' not in worker: errors.append('CHANAD_1_3_EMAIL_ENCRYPTION_MISSING')
if 'user_announcement_acknowledgements' not in worker or 'announcement_number' not in worker: errors.append('CHANAD_1_3_ANNOUNCEMENT_SEQUENCE_MISSING')
if 'tgWebAppData' not in (ROOT / 'apps/web/src/main.tsx').read_text(encoding='utf-8'): errors.append('CHANAD_TELEGRAM_QUERY_ALLOWLIST_MISSING')
if '/api/auth/telegram/challenge' not in worker or '/api/auth/telegram/poll' not in worker: errors.append('CHANAD_TELEGRAM_MEMBER_LOGIN_FLOW_MISSING')
if '/api/telegram/frontend-webhook' not in worker: errors.append('CHANAD_FRONTEND_BOT_WEBHOOK_MISSING')
if 'computeUniquePayableAmount(c.env.DB, amount)' not in worker or "channelCode === 'THAIPAY'" not in worker: errors.append('CHANAD_DEPOSIT_CHANNEL_ORDER_GUARD_MISSING')
if 'POPUP_IMAGE_REQUIRED_BEFORE_PUBLISH' not in worker: errors.append('CHANAD_ANNOUNCEMENT_IMAGE_PUBLISH_GUARD_MISSING')
if 'THAIPAY_CONFIG_ENCRYPTION_KEY' not in worker: errors.append('CHANAD_THAIPAY_TOKEN_ENCRYPTION_MISSING')
if 'ADMIN_PASSWORD' not in worker: errors.append('CHANAD_ADMIN_PASSWORD_AUTH_MISSING')
if 'chanad-worker' not in wrangler or 'chanad-production' not in wrangler or 'bwin999' in wrangler.lower(): errors.append('CHANAD_NEW_WORKER_D1_ISOLATION_MISSING')
if 'telegram_login_challenges' not in (ROOT / 'worker/migrations/0035_chanad_telegram_auth_and_admin_two_factor.sql').read_text(encoding='utf-8'): errors.append('CHANAD_TELEGRAM_AUTH_MIGRATION_MISSING')

if errors:
    print('CHANAD 1.5 STATIC PREFLIGHT: BLOCKED')
    print('\n'.join(f'- {item}' for item in errors))
    sys.exit(1)
print('CHANAD 1.5 STATIC PREFLIGHT: PASS (static checks only; not production approval)')
