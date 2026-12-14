import { unzipSync, strFromU8 } from 'fflate';
import { validateMath, exactRtp } from '../../../packages/dowin-engine/src/engine.js';

export const OFFICIAL_GAME_SDK_SHA256 = '0cfc7ac4164dbe41ff2977dab27fbb968b1f15c10102735a1bc81b8ad2c3a2c3';
const MULTIPLIER_PROVIDER_CODES = new Set(['AURORA','EMBER','MYTHIC','NEON']);
const NO_MULTIPLIER_PROVIDER_CODES = new Set(['WILD','DOWIN_GAMING']);
const SUPPORTED_PROVIDER_CODES = new Set([...MULTIPLIER_PROVIDER_CODES, ...NO_MULTIPLIER_PROVIDER_CODES]);
export const PKG_LIMITS = { maxZipBytes: 15 * 1024 * 1024, maxUnzippedBytes: 12 * 1024 * 1024, maxFileBytes: 1_800_000, maxFiles: 400 };
const ALLOWED_EXT: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8'
};
const TEXT_EXT = new Set(['html', 'js', 'mjs', 'css', 'json', 'svg', 'txt', 'md']);
const FORBIDDEN: Array<[RegExp, string]> = [
  [/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/i, 'PRIVATE_KEY'],
  [/\b(?:TELEGRAM_BOT_TOKEN|ADMIN_INIT_TOKEN|ADMIN_API_KEY|ADMIN_PASSWORD|CLOUDFLARE_API_TOKEN)\b/, 'PLATFORM_SECRET_NAME'],
  [/gbwin22_(?:user|admin)_token_v2|bwin999_(?:user|admin)_token/i, 'PLATFORM_TOKEN_KEY'],
  [/document\s*\.\s*cookie/i, 'DOCUMENT_COOKIE'], [/\beval\s*\(/, 'EVAL'], [/new\s+Function\s*\(/, 'NEW_FUNCTION'], [/\bimportScripts\s*\(/, 'IMPORT_SCRIPTS'],
  [/\bXMLHttpRequest\b|\bnew\s+WebSocket\b|\bnavigator\s*\.\s*sendBeacon\b/, 'DIRECT_NETWORK_API'], [/\bfetch\s*\(\s*['"`]https?:/i, 'EXTERNAL_FETCH'],
  [/\bwindow\s*\.\s*top\b|\btop\s*\.\s*location\b|\bparent\s*\.\s*location\b/, 'FRAME_ESCAPE'], [/\blocalStorage\s*\.\s*(?:getItem|setItem)\s*\(\s*['"`](?:bwin|gbwin)/i, 'PLATFORM_STORAGE_KEY']
];
export interface PackageIssue { code: string; file?: string; detail?: string; }
export interface ValidatedPackage {
  gameCode: string; version: string; categoryCode: string; entrypoint: string; nameTh?: string; nameEn?: string; cover?: string; manifest: Record<string, unknown>;
  mathJson: string | null; rtpPercent: number | null; files: Array<{ path: string; mime: string; size: number; sha256: string; content: Uint8Array }>; zipSha256: string; zipSize: number;
}
const safePath = (n: string) => !!n && n.length <= 200 && !n.startsWith('/') && !n.includes('\\') && !/[\u0000-\u001f]/.test(n) && n.split('/').every((p) => p && p !== '.' && p !== '..') && /^[A-Za-z0-9._\-/ ]+$/.test(n);
export async function sha256Bytes(data: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data as unknown as ArrayBuffer);
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function validateGamePackage(zipBytes: Uint8Array): Promise<{ ok: true; pkg: ValidatedPackage } | { ok: false; issues: PackageIssue[] }> {
  const issues: PackageIssue[] = [];
  if (zipBytes.byteLength === 0 || zipBytes.byteLength > PKG_LIMITS.maxZipBytes) return { ok: false, issues: [{ code: 'ZIP_SIZE_INVALID', detail: `max ${PKG_LIMITS.maxZipBytes} bytes` }] };
  let total = 0, count = 0; let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(zipBytes, { filter: (f) => { if (f.name.endsWith('/')) return false; count++; total += f.originalSize; if (count > PKG_LIMITS.maxFiles || total > PKG_LIMITS.maxUnzippedBytes || f.originalSize > PKG_LIMITS.maxFileBytes) throw new Error('ZIP_LIMIT'); return true; } });
  } catch (e) { return { ok: false, issues: [{ code: (e as Error).message === 'ZIP_LIMIT' ? 'ZIP_LIMIT_EXCEEDED' : 'ZIP_UNREADABLE', detail: `files<=${PKG_LIMITS.maxFiles}, unzipped<=${PKG_LIMITS.maxUnzippedBytes}, single file<=${PKG_LIMITS.maxFileBytes}` }] }; }
  let entries = Object.entries(raw);
  if (!raw['manifest.json']) { const tops = new Set(entries.map(([n]) => n.split('/')[0])); if (tops.size === 1) { const pre = `${[...tops][0]}/`; if (entries.every(([n]) => n.startsWith(pre)) && raw[`${pre}manifest.json`]) entries = entries.map(([n, d]) => [n.slice(pre.length), d]); } }
  const files = new Map<string, Uint8Array>(entries);
  for (const [name, data] of files) {
    if (!safePath(name)) { issues.push({ code: 'UNSAFE_PATH', file: name }); continue; }
    const ext = name.split('.').pop()!.toLowerCase();
    if (!ALLOWED_EXT[ext]) { issues.push({ code: 'FILE_TYPE_NOT_ALLOWED', file: name, detail: `.${ext}` }); continue; }
    if (!TEXT_EXT.has(ext)) continue;
    const text = strFromU8(data);
    for (const [re, code] of FORBIDDEN) if (re.test(text)) issues.push({ code: `UNSAFE_SOURCE_${code}`, file: name });
    if (ext === 'html') {
      if (/<script\b(?![^>]*\bsrc\s*=)(?![^>]*type\s*=\s*["']application\/json["'])[^>]*>/i.test(text)) issues.push({ code: 'INLINE_SCRIPT_NOT_ALLOWED', file: name });
      if (/\son[a-z]{3,20}\s*=\s*["']/i.test(text)) issues.push({ code: 'INLINE_EVENT_HANDLER_NOT_ALLOWED', file: name });
      if (/<(?:iframe|object|embed|form)\b/i.test(text)) issues.push({ code: 'HTML_ELEMENT_NOT_ALLOWED', file: name });
      if (/(?:src|href)\s*=\s*["']https?:\/\//i.test(text)) issues.push({ code: 'EXTERNAL_RESOURCE_NOT_ALLOWED', file: name });
    }
    if (ext === 'css' && /url\(\s*['"]?https?:\/\//i.test(text)) issues.push({ code: 'EXTERNAL_RESOURCE_NOT_ALLOWED', file: name });
  }
  const mb = files.get('manifest.json');
  if (!mb) return { ok: false, issues: [...issues, { code: 'MANIFEST_JSON_REQUIRED_AT_ZIP_ROOT' }] };
  let manifest: Record<string, unknown>;
  try { manifest = JSON.parse(strFromU8(mb)); } catch { return { ok: false, issues: [...issues, { code: 'MANIFEST_JSON_INVALID' }] }; }
  const gameCode = String(manifest.gameCode ?? ''), version = String(manifest.version ?? ''), categoryCode = String(manifest.categoryCode ?? '');
  const entrypoint = String(manifest.entrypoint ?? manifest.entry ?? '');
  if (!/^[A-Z0-9_]{2,32}$/.test(gameCode)) issues.push({ code: 'INVALID_GAME_CODE' });
  if (!/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(version)) issues.push({ code: 'INVALID_SEMVER' });
  if (!['slots','3d_lottery','fishing','sports','baccarat'].includes(categoryCode)) issues.push({ code: 'INVALID_CATEGORY_CODE' });
  if (manifest.loader !== 'DOWIN GAMING') issues.push({ code: 'LOADER_MUST_BE_DOWIN_GAMING' });
  if (manifest.templateOnly === true) issues.push({ code: 'TEMPLATE_PACKAGE_NOT_PUBLISHABLE', detail: 'remove templateOnly only after replacing demo game code and math.json' });
  if (manifest.schemaVersion !== 1 || manifest.protocol !== 'bwin999-game-v1') issues.push({ code: 'GAME_PROTOCOL_UNSUPPORTED', detail: 'manifest requires schemaVersion=1 and protocol=bwin999-game-v1' });
  if (!['balance','round','history','close'].every((x) => Array.isArray(manifest.capabilities) && manifest.capabilities.includes(x))) issues.push({ code: 'GAME_CAPABILITIES_INCOMPLETE', detail: 'capabilities must include balance, round, history, close' });
  if (categoryCode === 'slots') {
    if (manifest.selfOwned === true) issues.push({ code: 'SLOT_MUST_HAVE_PROVIDER' });
    if (typeof manifest.providerCode !== 'string' || !SUPPORTED_PROVIDER_CODES.has(manifest.providerCode)) issues.push({ code: 'SLOT_PROVIDER_UNSUPPORTED' });
    if (MULTIPLIER_PROVIDER_CODES.has(String(manifest.providerCode)) && (!Number.isInteger(manifest.multiplier) || Number(manifest.multiplier) < 1000 || Number(manifest.multiplier) > 10000)) issues.push({ code: 'INVALID_SLOT_MULTIPLIER', detail: 'AURORA/EMBER/MYTHIC/NEON require an integer multiplier from 1000 to 10000' });
    if (NO_MULTIPLIER_PROVIDER_CODES.has(String(manifest.providerCode)) && manifest.multiplier !== null) issues.push({ code: 'PROVIDER_MULTIPLIER_MUST_BE_HIDDEN', detail: 'WILD and DOWIN_GAMING require multiplier=null' });
  }
  if (manifest.selfOwned === true && manifest.providerCode) issues.push({ code: 'SELF_OWNED_CANNOT_HAVE_PROVIDER' });
  if (categoryCode !== 'slots' && manifest.selfOwned !== true) issues.push({ code: 'NON_SLOT_MUST_BE_SELF_OWNED' });
  if (categoryCode !== 'slots' && manifest.multiplier !== null) issues.push({ code: 'NON_SLOT_MULTIPLIER_NOT_ALLOWED' });
  if (manifest.math !== 'math.json') issues.push({ code: 'MATH_PATH_MUST_BE_STANDARD', detail: 'math must be math.json at package root' });
  if (manifest.selfOwned !== true && categoryCode === 'slots' && (typeof manifest.providerCode !== 'string' || !/^[A-Z0-9_]{2,32}$/.test(manifest.providerCode))) issues.push({ code: 'SLOT_PROVIDER_REQUIRED' });
  if (!safePath(entrypoint) || !entrypoint.toLowerCase().endsWith('.html')) issues.push({ code: 'INVALID_ENTRYPOINT_PATH' }); else if (!files.has(entrypoint)) issues.push({ code: 'ENTRYPOINT_FILE_MISSING', file: entrypoint });
  if (!files.has('bwin999-game-sdk.js')) issues.push({ code: 'OFFICIAL_GAME_SDK_REQUIRED', file: 'bwin999-game-sdk.js' });
  else { const sdkBytes = files.get('bwin999-game-sdk.js')!; const sdk = strFromU8(sdkBytes); if (!sdk.includes('BWIN999GameSDK') || !sdk.includes('bwin999-game-v1') || await sha256Bytes(sdkBytes) !== OFFICIAL_GAME_SDK_SHA256) issues.push({ code: 'OFFICIAL_GAME_SDK_INVALID', file: 'bwin999-game-sdk.js' }); }
  if (files.has(entrypoint)) { const html = strFromU8(files.get(entrypoint)!); if (!/<script[^>]+src=[\"'][^\"']*bwin999-game-sdk\.js[\"']/i.test(html)) issues.push({ code: 'OFFICIAL_GAME_SDK_NOT_LOADED', file: entrypoint }); }
  const nm = manifest.name as Record<string, string> | string | undefined;
  const nameTh = typeof nm === 'object' && nm ? String(nm.th || '').slice(0, 80) : typeof manifest.nameTh === 'string' ? manifest.nameTh.slice(0, 80) : undefined;
  const nameEn = typeof manifest.nameEn === 'string' ? manifest.nameEn.slice(0, 80) : typeof nm === 'string' ? nm.slice(0, 80) : undefined;
  const cover = typeof manifest.cover === 'string' ? manifest.cover : undefined;
  if (cover && (!safePath(cover) || !files.has(cover))) issues.push({ code: 'COVER_FILE_MISSING', file: cover });
  // Settlement math: declarative line-v1 config validated by the same engine that settles real money.
  let mathJson: string | null = null, rtpPercent: number | null = null;
  const mathPath = typeof manifest.math === 'string' ? manifest.math : (files.has('math.json') ? 'math.json' : '');
  if (!mathPath) issues.push({ code: 'MATH_JSON_REQUIRED', detail: 'real settlement needs a line-v1 math.json' });
  else {
    const bytes = files.get(mathPath);
    if (!bytes) issues.push({ code: 'MATH_FILE_MISSING', file: mathPath });
    else {
      try {
        const cfg = JSON.parse(strFromU8(bytes)); const errs: string[] = validateMath(cfg);
        if (errs.length) errs.forEach((e) => issues.push({ code: 'MATH_INVALID', file: mathPath, detail: e }));
        else { rtpPercent = Math.round(exactRtp(cfg) * 100000) / 1000; if (rtpPercent > 100 || rtpPercent < 80) issues.push({ code: 'MATH_RTP_OUT_OF_RANGE', detail: `${rtpPercent}% (allowed 80-100)` }); const maxRuleMultiplier = Math.max(...cfg.rules.map((r: { mult: number }) => Number(r.mult))); if (categoryCode === 'slots' && MULTIPLIER_PROVIDER_CODES.has(String(manifest.providerCode)) && maxRuleMultiplier !== Number(manifest.multiplier)) issues.push({ code: 'MANIFEST_MULTIPLIER_MATH_MISMATCH', detail: `manifest=${String(manifest.multiplier)} math=${String(maxRuleMultiplier)}` }); mathJson = JSON.stringify(cfg); if (mathJson.length > 65000) issues.push({ code: 'MATH_TOO_LARGE' }); }
      } catch { issues.push({ code: 'MATH_JSON_INVALID', file: mathPath }); }
    }
  }
  if (issues.length) return { ok: false, issues };
  const out: ValidatedPackage['files'] = [];
  for (const [path, content] of files) out.push({ path, mime: ALLOWED_EXT[path.split('.').pop()!.toLowerCase()], size: content.byteLength, sha256: await sha256Bytes(content), content });
  return { ok: true, pkg: { gameCode, version, categoryCode, entrypoint, nameTh, nameEn, cover, manifest, mathJson, rtpPercent, files: out, zipSha256: await sha256Bytes(zipBytes), zipSize: zipBytes.byteLength } };
}
