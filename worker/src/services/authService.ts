
export function calculateAccountLockUntil(
  failedAttempts: number,
  attemptLimit: number,
  lockMinutes: number,
  nowMs = Date.now()
): string | null {
  const threshold = Math.max(1, Math.floor(attemptLimit));
  if (!Number.isFinite(failedAttempts) || failedAttempts < threshold) return null;
  const duration = Math.max(1, Math.min(120, Math.floor(lockMinutes)));
  return new Date(nowMs + duration * 60 * 1000).toISOString();
}

export interface AuthSessionUser {
userId: string;
username: string;
vipLevel: number;
isDemoUser: boolean;
}
export interface AuthSessionAdmin {
adminId: string;
username: string;
roleCode: string;
}
export function constantTimeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  const max = Math.max(left.length, right.length);
  for (let i = 0; i < max; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}
export async function sha256Hex(raw: string): Promise<string> {
const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
return Array.from(new Uint8Array(buf))
.map((b) => b.toString(16).padStart(2, '0'))
.join('');
}
export async function verifyPasswordOrPin(
plainInput: string,
storedValue: string | null | undefined,
pepper = 'gbwin22-salt-v2'
): Promise<boolean> {
if (!plainInput || !storedValue) return false;
if (storedValue.startsWith('pbkdf2:')) {
const parts = storedValue.split(':');
if (parts.length !== 4) return false;
const iterations = Number(parts[1]);
const saltHex = parts[2];
const expectedHex = parts[3];
const actualHex = await derivePbkdf2Hex(plainInput, saltHex, iterations);
return constantTimeEqual(actualHex, expectedHex);
}
if (storedValue.startsWith('sha256:')) {
const expectedHex = storedValue.slice('sha256:'.length);
const actualHex = await sha256Hex(`${pepper}:${plainInput}`);
return constantTimeEqual(actualHex, expectedHex);
}
return false;
}
async function derivePbkdf2Hex(password: string, saltHex: string, iterations = 100000): Promise<string> {
const keyMaterial = await crypto.subtle.importKey(
'raw',
new TextEncoder().encode(password),
'PBKDF2',
false,
['deriveBits']
);
const saltBytes = new Uint8Array(saltHex.match(/.{1,2}/g)!.map((byte) => parseInt(byte, 16)));
const bits = await crypto.subtle.deriveBits(
{ name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
keyMaterial,
256
);
return Array.from(new Uint8Array(bits))
.map((b) => b.toString(16).padStart(2, '0'))
.join('');
}
export async function hashSecretForStorage(plainInput: string): Promise<string> {
const saltBytes = crypto.getRandomValues(new Uint8Array(16));
const saltHex = Array.from(saltBytes)
.map((b) => b.toString(16).padStart(2, '0'))
.join('');
const iterations = 100000;
const hashHex = await derivePbkdf2Hex(plainInput, saltHex, iterations);
return `pbkdf2:${iterations}:${saltHex}:${hashHex}`;
}
export function extractBearerToken(authHeader: string | undefined): string | null {
if (!authHeader) return null;
const parts = authHeader.trim().split(/\s+/);
if (parts.length === 2 && parts[0].toLowerCase() === 'bearer' && parts[1]) {
return parts[1].trim();
}
return null;
}
export async function issueUserSession(db: D1Database, userId: string, ttlHours = 24 * 7) {
const token = `usr_${crypto.randomUUID().replace(/-/g, '')}_${crypto.randomUUID().replace(/-/g, '')}`;
const tokenHash = await sha256Hex(token);
const now = new Date();
const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
await db
.prepare('INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
.bind(tokenHash, userId, expiresAt, now.toISOString())
.run();
return { token, expiresAt };
}
export async function resolveUserSession(
db: D1Database,
authHeader: string | undefined
): Promise<AuthSessionUser | null> {
const token = extractBearerToken(authHeader);
if (!token) return null;
const tokenHash = await sha256Hex(token);
const nowIso = new Date().toISOString();
const row = await db
.prepare(
`SELECT u.id AS user_id, u.username, u.vip_level, s.expires_at FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND u.status = 'ACTIVE'`
)
.bind(tokenHash)
.first<{ user_id: string; username: string; vip_level: number; expires_at: string }>();
if (row && row.expires_at > nowIso) {
return {
userId: row.user_id,
username: row.username,
vipLevel: row.vip_level,
isDemoUser: false
};
}
return null;
}
export async function issueAdminSession(
db: D1Database,
adminId: string,
roleCode: string,
ttlHours = 12
) {
const token = `adm_${crypto.randomUUID().replace(/-/g, '')}_${crypto.randomUUID().replace(/-/g, '')}`;
const tokenHash = await sha256Hex(token);
const now = new Date();
const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
await db
.prepare('INSERT INTO admin_sessions (token_hash, admin_id, role_code, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
.bind(tokenHash, adminId, roleCode, expiresAt, now.toISOString())
.run();
return { token, expiresAt };
}
export async function resolveAdminSession(
db: D1Database,
authHeader: string | undefined,
adminApiKeyHeader: string | undefined,
configuredAdminKey: string | undefined
): Promise<AuthSessionAdmin | null> {
const token = extractBearerToken(authHeader);
if (token) {
const tokenHash = await sha256Hex(token);
const nowIso = new Date().toISOString();
const row = await db
.prepare(
`SELECT s.admin_id, s.role_code, s.expires_at, a.username FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id WHERE s.token_hash = ? AND a.status = 'ACTIVE'`
)
.bind(tokenHash)
.first<{ admin_id: string; role_code: string; expires_at: string; username: string }>();
if (row && row.expires_at > nowIso) {
return {
adminId: row.admin_id,
username: row.username,
roleCode: row.role_code
};
}
return null;
}
// Static API keys are never accepted as an administrator identity.
void adminApiKeyHeader;
void configuredAdminKey;
return null;
}
