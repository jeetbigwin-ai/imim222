import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration=fs.readFileSync('worker/migrations/0024_v91_dual_checkin_calendar.sql','utf8');
const worker=fs.readFileSync('worker/src/index.ts','utf8');
const ui=fs.readFileSync('apps/web/src/components/CheckinPage.tsx','utf8');
const admin=fs.readFileSync('worker/src/v9Routes.ts','utf8');

test('dual check-in migration isolates NORMAL and GOLD per Bangkok day',()=>{
 assert.match(migration,/UNIQUE\(user_id, day_bkk, checkin_type\)/);
 assert.match(migration,/checkin_type IN \('NORMAL','GOLD'\)/);
 assert.match(migration,/INSERT OR IGNORE INTO checkin_records[\s\S]*FROM user_checkins/);
});
test('gold check-in is server-gated by same-day approved deposits and settled game records',()=>{
 assert.match(worker,/GOLD_CHECKIN_NOT_ELIGIBLE/);
 assert.match(worker,/status='APPROVED'[\s\S]*reviewed_at>=\?[\s\S]*reviewed_at<\?/);
 assert.match(worker,/SUM\(bet_amount\)[\s\S]*FROM game_records/);
});
test('check-in calendar renders 1 through 30 and shows separate stamp types',()=>{
 assert.match(ui,/Array\.from\(\{length:30\}/);
 assert.match(ui,/checkin_type/);
 assert.match(ui,/เช็กอินปกติ/);
 assert.match(ui,/เช็กอินทอง/);
 assert.match(ui,/bw-confetti/);
});
test('admin can configure check-in rewards with bounded amounts and audit logging',()=>{
 assert.match(admin,/api\/admin\/v9\/checkin/);
 assert.match(admin,/INVALID_CHECKIN_REWARD/);
 assert.match(admin,/UPDATE_CHECKIN_SETTINGS/);
});
