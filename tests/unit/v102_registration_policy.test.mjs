import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const worker = fs.readFileSync('worker/src/index.ts', 'utf8');
const ui = fs.readFileSync('apps/web/src/App.tsx', 'utf8');
const migration = fs.readFileSync('worker/migrations/0028_v102_registration_email.sql', 'utf8');

test('V10.2 registration enforces strong alphanumeric username and password on the server', () => {
  assert.match(worker, /USERNAME_OR_PASSWORD_POLICY_FAILED/);
  assert.match(worker, /\[A-Za-z\\d\]\{9,32\}/);
  assert.match(worker, /\[A-Za-z\\d\]\{9,128\}/);
});

test('CHANAD registration requires only username and password; email binding is optional after signup', () => {
  assert.match(worker, /const email = String\(body.email \|\| ''\)/);
  assert.match(worker, /if \(email && !/);
  assert.match(worker, /EMAIL_ALREADY_EXISTS/);
  assert.doesNotMatch(ui, /authEmail/);
  assert.match(worker, /INSERT INTO user_security/);
  assert.match(worker, /INSERT INTO referral_codes/);
  assert.match(migration, /ALTER TABLE users ADD COLUMN email TEXT/);
  assert.match(migration, /UNIQUE INDEX.*lower\(email\)/);
});

test('V10.2 invite code is optional and validated before creating an attribution', () => {
  assert.match(worker, /inviteCode\?: string/);
  assert.match(worker, /INVALID_INVITE_CODE_FORMAT/);
  assert.match(worker, /INSERT INTO referral_bindings \(invitee_id,inviter_id,bound_at\)/);
});

test('V10.2 CAPTCHA is risk-triggered for registration rather than mandatory on every attempt', () => {
  assert.match(worker, /const captchaRequired = Number\(registrationAttempts\?\.total \|\| 0\) >= 2/);
  assert.match(worker, /if \(captchaRequired && !\(await consumeCaptcha/);
  assert.match(ui, /ตรวจพบความเสี่ยง/);
  assert.doesNotMatch(ui, /authMode === 'register' \|\| captchaRequired/);
});

const rebateRoute = worker.slice(worker.indexOf("app.get('/api/user/rebate'"), worker.indexOf("// Four-digit, short-lived"));
test('V10.2 fixed 2.5% rebate is server-calculated, ledger-backed, and limited to one claim per 15 minutes', () => {
  assert.match(rebateRoute, /Math\.round\(turnover \* 2\.5\) \/ 100/);
  assert.match(rebateRoute, /REWARD_CLAIM/);
  assert.match(rebateRoute, /15 \* 60 \* 1000/);
  assert.match(rebateRoute, /NOT EXISTS \(SELECT 1 FROM rebate_claims/);
  assert.match(fs.readFileSync('worker/migrations/0029_v102_rebate_claims.sql','utf8'), /rate_percent REAL NOT NULL CHECK \(rate_percent = 2\.5\)/);
});

test('V10.2 keeps public game browsing and support reachable without login', () => {
  assert.doesNotMatch(ui, /onClickCapture=/);
  assert.match(ui, /auth-support-entry/);
  assert.match(ui, /navigate\('support'\)/);
});
