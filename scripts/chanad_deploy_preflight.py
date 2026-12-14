#!/usr/bin/env python3
"""Hard deployment gate: refuses placeholders and legacy Worker/D1 bindings."""
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
wrangler = (root / 'worker/wrangler.toml').read_text(encoding='utf-8')
errors = []
if not re.search(r'^name\s*=\s*"chanad-worker"\s*$', wrangler, re.M): errors.append('WORKER_NAME_MUST_BE_CHANAD_WORKER')
if not re.search(r'database_name\s*=\s*"chanad-production"', wrangler): errors.append('D1_NAME_MUST_BE_CHANAD_PRODUCTION')
match = re.search(r'database_id\s*=\s*"([^"]+)"', wrangler)
if not match or match.group(1) == 'REPLACE_WITH_NEW_CHANAD_D1_DATABASE_ID' or not re.fullmatch(r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', match.group(1)):
    errors.append('NEW_D1_DATABASE_ID_NOT_CONFIGURED')
if 'bwin999' in wrangler.lower() or 'boss' in wrangler.lower(): errors.append('LEGACY_RESOURCE_REFERENCE_FOUND')
if wrangler.count('[[d1_databases]]') != 1: errors.append('EXACTLY_ONE_NEW_D1_BINDING_REQUIRED')
if 'service =' in wrangler.lower() or 'service_binding' in wrangler.lower(): errors.append('LEGACY_SERVICE_BINDING_FORBIDDEN')
if not re.search(r'ENABLE_REAL_PAYMENTS\s*=\s*"true"', wrangler): errors.append('REAL_PAYMENTS_MUST_REMAIN_ENABLED')
if not re.search(r'ENABLE_REAL_GAME_SETTLEMENT\s*=\s*"true"', wrangler): errors.append('REAL_GAME_SETTLEMENT_MUST_REMAIN_ENABLED')
if errors:
    print('CHANAD NEW-PROJECT DEPLOYMENT BLOCKED')
    for error in errors: print(f'- {error}')
    sys.exit(1)
print('CHANAD NEW-PROJECT DEPLOYMENT PREFLIGHT: PASS')
